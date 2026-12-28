// Package anytls implements the AnyTLS outbound: TCP streams multiplexed over a
// single TLS connection.
//
// Wire format (v2), as used by anytls-go and sing-box:
//
//	client -> server  sha256(password)[32] | padding length uint16be | padding
//	frame             cmd(1) | stream id uint32be | length uint16be | data
//
// The client opens the session with a settings frame, then one SYN per stream;
// the destination (SOCKS5 address form) is the first PSH on that stream, and the
// server answers with SYNACK. Padding frames (cmdWaste) are optional for the
// client: a server that sees a different padding scheme answers with an update
// frame, which this client ignores.
package anytls

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"io"
	"net"
	"sync"
	"time"

	"github.com/xtls/xray-core/app/policy"
	proxyman "github.com/xtls/xray-core/app/proxyman/outbound"
	"github.com/xtls/xray-core/common/buf"
	"github.com/xtls/xray-core/common/errors"
	xnet "github.com/xtls/xray-core/common/net"
	"github.com/xtls/xray-core/common/protocol"
	"github.com/xtls/xray-core/common/retry"
	"github.com/xtls/xray-core/common/session"
	"github.com/xtls/xray-core/common/signal"
	"github.com/xtls/xray-core/common/task"
	"github.com/xtls/xray-core/core/runtime"
	"github.com/xtls/xray-core/transport/internet/stat"
)

const (
	cmdWaste          = 0
	cmdSYN            = 1
	cmdPSH            = 2
	cmdFIN            = 3
	cmdSettings       = 4
	cmdSYNACK         = 7
	cmdHeartRequest   = 8
	cmdHeartResponse  = 9
	cmdServerSettings = 10

	headerSize = 7
	maxPayload = 32768

	synAckTimeout = 8 * time.Second
)

type Client struct {
	parent        *proxyman.Handler
	server        *protocol.ServerSpec
	password      string
	policyManager *policy.Instance
}

func NewClient(ctx context.Context, config *ClientConfig) (*Client, error) {
	instance := runtime.MustFromContext(ctx)
	if config.Server == nil {
		return nil, errors.New("anytls: no target server found")
	}
	server, err := protocol.NewServerSpecFromPB(config.Server)
	if err != nil {
		return nil, errors.New("anytls: failed to read server spec").Base(err)
	}
	return &Client{
		parent:        proxyman.FromContext(ctx),
		server:        server,
		password:      config.Password,
		policyManager: instance.Policy,
	}, nil
}

// Process implements proxy.Outbound.
func (c *Client) Process(ctx context.Context, link *buf.Link) error {
	outbounds := session.OutboundsFromContext(ctx)
	ob := outbounds[len(outbounds)-1]
	if !ob.Target.IsValid() {
		return errors.New("anytls: target not specified")
	}
	if ob.Target.Network != xnet.Network_TCP {
		return errors.New("anytls: only TCP is supported")
	}
	ob.Name = "anytls"
	ob.CanSpliceCopy = 3

	var conn stat.Connection
	if err := retry.ExponentialBackoff(5, 100).On(func() error {
		rawConn, err := c.parent.Transport.Dial(ctx, c.server.Destination)
		if err != nil {
			return err
		}
		conn = c.parent.WrapStatConn(rawConn)
		return nil
	}); err != nil {
		return errors.New("anytls: failed to reach the server").Base(err)
	}
	defer conn.Close()

	ac, err := c.handshake(conn, ob.Target)
	if err != nil {
		return err
	}
	defer ac.Close()
	errors.LogInfo(ctx, "tunneling request to ", ob.Target, " via anytls")

	sessionPolicy := c.policyManager.ForLevel(0)
	ctx, cancel := context.WithCancel(ctx)
	timer := signal.CancelAfterInactivity(ctx, cancel, sessionPolicy.Timeouts.ConnectionIdle)

	requestDone := func() error {
		defer timer.SetTimeout(sessionPolicy.Timeouts.DownlinkOnly)
		return buf.Copy(link.Reader, buf.NewWriter(ac), buf.UpdateActivity(timer))
	}
	responseDone := func() error {
		defer timer.SetTimeout(sessionPolicy.Timeouts.UplinkOnly)
		return buf.Copy(buf.NewReader(ac), link.Writer, buf.UpdateActivity(timer))
	}
	if err := task.Run(ctx, requestDone, task.OnSuccess(responseDone, task.Close(link.Writer))); err != nil {
		return errors.New("anytls: connection ends").Base(err)
	}
	return nil
}

// handshake writes the auth header, the settings frame, the SYN and the target
// address, then waits for SYNACK so a rejected target surfaces as the stream error.
func (c *Client) handshake(conn net.Conn, target xnet.Destination) (*anytlsConn, error) {
	sum := sha256.Sum256([]byte(c.password))
	hdr := make([]byte, 34)
	copy(hdr, sum[:])
	// padding length 0: the server tolerates an unpadded client.
	if _, err := conn.Write(hdr); err != nil {
		return nil, errors.New("anytls: failed to send the auth header").Base(err)
	}
	ac := &anytlsConn{Conn: conn, br: bufio.NewReader(conn), streamID: 1}
	// settings must precede the first SYN; v=2 enables SYNACK.
	if err := ac.writeFrame(cmdSettings, 0, []byte("v=2\nclient=xray\n")); err != nil {
		return nil, errors.New("anytls: failed to send settings").Base(err)
	}
	if err := ac.writeFrame(cmdSYN, ac.streamID, nil); err != nil {
		return nil, errors.New("anytls: failed to send SYN").Base(err)
	}
	if err := ac.writeFrame(cmdPSH, ac.streamID, socksAddr(target)); err != nil {
		return nil, errors.New("anytls: failed to send the target").Base(err)
	}
	if err := ac.waitSynAck(); err != nil {
		return nil, err
	}
	return ac, nil
}

func socksAddr(dest xnet.Destination) []byte {
	port := dest.Port
	out := make([]byte, 0, 1+16+2)
	switch {
	case dest.Address.Family().IsIPv4():
		out = append(out, 1)
		out = append(out, dest.Address.IP().To4()...)
	case dest.Address.Family().IsIPv6():
		out = append(out, 4)
		out = append(out, dest.Address.IP().To16()...)
	default:
		d := dest.Address.Domain()
		out = append(out, 3, byte(len(d)))
		out = append(out, d...)
	}
	return append(out, byte(port>>8), byte(port))
}

type anytlsConn struct {
	net.Conn
	br       *bufio.Reader
	streamID uint32

	wmu sync.Mutex
	rb  []byte
}

func (a *anytlsConn) writeFrame(cmd byte, sid uint32, data []byte) error {
	if len(data) > 0xffff {
		return errors.New("anytls: frame too large")
	}
	frame := make([]byte, headerSize+len(data))
	frame[0] = cmd
	binary.BigEndian.PutUint32(frame[1:], sid)
	binary.BigEndian.PutUint16(frame[5:], uint16(len(data)))
	copy(frame[headerSize:], data)
	a.wmu.Lock()
	_, err := a.Conn.Write(frame)
	a.wmu.Unlock()
	return err
}

// waitSynAck reads frames until the server acknowledges stream 1. Settings the
// server sends (an updated padding scheme, its own settings) are dropped.
func (a *anytlsConn) waitSynAck() error {
	a.Conn.SetReadDeadline(time.Now().Add(synAckTimeout))
	defer a.Conn.SetReadDeadline(time.Time{})
	for {
		cmd, _, data, err := a.readFrame()
		if err != nil {
			return errors.New("anytls: no SYNACK").Base(err)
		}
		switch cmd {
		case cmdSYNACK:
			if len(data) > 0 {
				return errors.New("anytls: remote: ", string(data))
			}
			return nil
		case cmdHeartRequest:
			a.writeFrame(cmdHeartResponse, 0, nil)
		case cmdPSH:
			// early payload before SYNACK: keep it for Read
			a.rb = append(a.rb, data...)
		case cmdFIN:
			return errors.New("anytls: closed before SYNACK")
		}
	}
}

func (a *anytlsConn) readFrame() (byte, uint32, []byte, error) {
	hdr := make([]byte, headerSize)
	if _, err := io.ReadFull(a.br, hdr); err != nil {
		return 0, 0, nil, err
	}
	n := int(binary.BigEndian.Uint16(hdr[5:]))
	var data []byte
	if n > 0 {
		data = make([]byte, n)
		if _, err := io.ReadFull(a.br, data); err != nil {
			return 0, 0, nil, err
		}
	}
	return hdr[0], binary.BigEndian.Uint32(hdr[1:]), data, nil
}

func (a *anytlsConn) Read(p []byte) (int, error) {
	for len(a.rb) == 0 {
		cmd, sid, data, err := a.readFrame()
		if err != nil {
			return 0, err
		}
		switch cmd {
		case cmdPSH:
			a.rb = data
		case cmdFIN:
			return 0, io.EOF
		case cmdHeartRequest:
			a.writeFrame(cmdHeartResponse, sid, nil)
		case cmdSYNACK:
			if len(data) > 0 {
				return 0, errors.New("anytls: remote: ", string(data))
			}
		}
	}
	n := copy(p, a.rb)
	a.rb = a.rb[n:]
	return n, nil
}

func (a *anytlsConn) Write(p []byte) (int, error) {
	total := 0
	for len(p) > 0 {
		n := len(p)
		if n > maxPayload {
			n = maxPayload
		}
		if err := a.writeFrame(cmdPSH, a.streamID, p[:n]); err != nil {
			return total, err
		}
		total += n
		p = p[n:]
	}
	return total, nil
}

func (a *anytlsConn) Close() error {
	_ = a.writeFrame(cmdFIN, a.streamID, nil)
	return a.Conn.Close()
}
