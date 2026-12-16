// tcping: time a bare TCP handshake to host:port. Port of v2rayNG's
// SpeedtestManager.socketConnectTime() (Socket.connect with a timeout) for the
// "TCPing" node test and for the pre-check of the "Check HTTP" (real delay) test.
//
// Usage: tcping <ip[,ip...]> <port> [timeout_ms]
//
// IP literals only: this applet never resolves names (no getaddrinfo). The app resolves the
// server domain first and passes the addresses, which are tried in order within the one timeout.
// Anything that is not an IP literal is ignored.
//
// Prints a single line: the connect time in milliseconds (>= 1), or -1 when the
// port is closed / the timeout hit / no usable IP was given.
// Exit: 0 = connected, 1 = failed (-1 printed), 2 = usage error.
//
// Differences from the Java original:
//  * no DNS at all, so the number is the TCP handshake alone;
//  * a root process connects as xray's own uid (MV_XRAY_UID in service/paths.h), the uid the
//    tun rules always bypass, so in root mode the probe leaves through the real interface
//    instead of being looped into the proxy and measuring the tunnel. When not root (non-root
//    mode, where the app is already outside the VPN) the switch is skipped.

#include <arpa/inet.h>
#include "service/paths.h"
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <net/if.h>
#include <netinet/in.h>
#include <poll.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

namespace {

const int kDefaultTimeoutMs = 1000;   // v2rayNG: socketConnectTime(url, port, 1000)

int64_t now_us() {
    timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000000LL + ts.tv_nsec / 1000;
}

struct Addr {
    sockaddr_storage ss;
    socklen_t len;
};

// "1.2.3.4", "2001:db8::1" or "fe80::1%wlan0" -> sockaddr. False for anything else (names).
bool parse_ip(std::string host, uint16_t port, Addr* out) {
    memset(out, 0, sizeof(*out));
    auto* v4 = reinterpret_cast<sockaddr_in*>(&out->ss);
    if (inet_pton(AF_INET, host.c_str(), &v4->sin_addr) == 1) {
        v4->sin_family = AF_INET;
        v4->sin_port = htons(port);
        out->len = sizeof(*v4);
        return true;
    }
    auto* v6 = reinterpret_cast<sockaddr_in6*>(&out->ss);
    size_t pct = host.find('%');
    if (pct != std::string::npos) {
        v6->sin6_scope_id = if_nametoindex(host.c_str() + pct + 1);
        host.resize(pct);
    }
    if (inet_pton(AF_INET6, host.c_str(), &v6->sin6_addr) != 1) return false;
    v6->sin6_family = AF_INET6;
    v6->sin6_port = htons(port);
    out->len = sizeof(*v6);
    return true;
}

// One non-blocking connect with an absolute deadline (CLOCK_MONOTONIC, microseconds).
// Returns elapsed microseconds, or -1.
int64_t connect_once(const Addr& a, int64_t deadline_us) {
    int fd = socket(a.ss.ss_family, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (fd < 0) return -1;
    int fl = fcntl(fd, F_GETFL, 0);
    if (fl < 0 || fcntl(fd, F_SETFL, fl | O_NONBLOCK) < 0) { close(fd); return -1; }

    int64_t start = now_us();
    int r = connect(fd, reinterpret_cast<const sockaddr*>(&a.ss), a.len);
    if (r < 0 && errno != EINPROGRESS && errno != EINTR) { close(fd); return -1; }
    if (r < 0) {
        for (;;) {
            int64_t left_ms = (deadline_us - now_us() + 999) / 1000;
            if (left_ms <= 0) { close(fd); return -1; }
            pollfd pf = { fd, POLLOUT, 0 };
            int pr = poll(&pf, 1, (int)left_ms);
            if (pr < 0 && errno == EINTR) continue;
            if (pr <= 0) { close(fd); return -1; }
            break;
        }
        int err = 0;
        socklen_t len = sizeof(err);
        if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &err, &len) < 0 || err != 0) { close(fd); return -1; }
    }
    int64_t elapsed = now_us() - start;
    close(fd);
    return elapsed;
}

}  // namespace

int run_tcping(int argc, char* argv[]) {
    if (argc < 3) {
        fprintf(stderr, "Usage: %s <ip[,ip...]> <port> [timeout_ms]\n", argc > 0 ? argv[0] : "tcping");
        return 2;
    }
    std::string hostArg = argv[1];
    char* end = nullptr;
    long port = strtol(argv[2], &end, 10);
    if (!end || *end || port < 1 || port > 65535) { fprintf(stderr, "bad port\n"); return 2; }
    long timeout_ms = kDefaultTimeoutMs;
    if (argc > 3) {
        timeout_ms = strtol(argv[3], &end, 10);
        if (!end || *end || timeout_ms < 1) timeout_ms = kDefaultTimeoutMs;
        if (timeout_ms > 60000) timeout_ms = 60000;
    }

    std::vector<Addr> addrs;
    for (size_t pos = 0; pos <= hostArg.size();) {
        size_t comma = hostArg.find(',', pos);
        if (comma == std::string::npos) comma = hostArg.size();
        std::string host = hostArg.substr(pos, comma - pos);
        pos = comma + 1;
        if (host.size() > 2 && host.front() == '[' && host.back() == ']') host = host.substr(1, host.size() - 2);
        if (host.empty()) continue;
        Addr a;
        if (parse_ip(host, (uint16_t)port, &a)) addrs.push_back(a);
    }

    // Root mode: give up root for good before connecting; xray's uid is bypassed by the tun rules.
    if (geteuid() == 0) {
        const gid_t inet = 3003;   // AID_INET
        (void)!setgroups(1, &inet);
        (void)!setresuid(MV_XRAY_UID, MV_XRAY_UID, MV_XRAY_UID);
    }

    int64_t deadline = now_us() + (int64_t)timeout_ms * 1000;
    int64_t best = -1;
    for (const Addr& a : addrs) {
        if (best >= 0 || now_us() >= deadline) break;
        best = connect_once(a, deadline);
    }

    if (best < 0) {
        puts("-1");
        return 1;
    }
    long long ms = (best + 999) / 1000;     // round up: a loopback connect must not read "0ms"
    if (ms < 1) ms = 1;
    printf("%lld\n", ms);
    return 0;
}

// ---------------------------------------------------------------------------
// tcpingm: many handshakes, one process.
//
// Usage: tcpingm <list-file> [timeout_ms] [concurrency]
//
// The list holds one target per line:  <id>\t<ip[,ip...]>\t<port>
// (blank lines and '#' comments are skipped; <id> is echoed back untouched and
// must not contain whitespace).  Every target gets its own deadline, the same
// timeout_ms the single tcping takes, and up to `concurrency` handshakes are in
// flight at once (default 16, capped at 64).
//
// Prints one line per target, in file order:  <id>\t<ms>   (ms >= 1, or -1).
// Exit: 0 = the list was processed (whatever the results), 2 = usage / no file.
//
// Why: a whole-category TCPing used to be one root-shell script per node, two
// at a time through the probe gate, each paying the shell round trip plus its
// own timeout.  A batch of unreachable nodes was therefore mostly overhead.
// One process with non-blocking connects times them all in parallel and costs
// a single shell call.  Same rules as tcping: IP literals only, root gives up
// root for xray's uid before the first socket (the tun rules always bypass
// it), addresses of one target are tried in order inside its one timeout.
// ---------------------------------------------------------------------------

namespace {

struct BatchTarget {
    std::string id;
    std::vector<Addr> addrs;
    size_t next = 0;
    int fd = -1;
    int64_t start = 0;        // when the current attempt called connect()
    int64_t deadline = 0;     // absolute, set when the target first gets a socket
    long long ms = -1;        // -1 = failed so far; stays -1 when it never connects
};

long long elapsed_ms(int64_t start_us) {
    long long ms = (now_us() - start_us + 999) / 1000;   // round up: loopback is not 0ms
    return ms < 1 ? 1 : ms;
}

// Begins the next address of t. True when a socket is now waiting in poll();
// false when t is finished (t.ms holds the answer, -1 if it never connected).
bool batch_start(BatchTarget& t, long timeout_ms) {
    int64_t now = now_us();
    if (t.deadline == 0) t.deadline = now + (int64_t)timeout_ms * 1000;
    while (t.next < t.addrs.size()) {
        if (now >= t.deadline) return false;
        const Addr& a = t.addrs[t.next++];
        int fd = socket(a.ss.ss_family, SOCK_STREAM | SOCK_CLOEXEC, 0);
        if (fd < 0) continue;
        int fl = fcntl(fd, F_GETFL, 0);
        if (fl < 0 || fcntl(fd, F_SETFL, fl | O_NONBLOCK) < 0) { close(fd); continue; }
        t.start = now_us();
        int r = connect(fd, reinterpret_cast<const sockaddr*>(&a.ss), a.len);
        if (r == 0) { t.ms = elapsed_ms(t.start); close(fd); return false; }
        if (r < 0 && (errno == EINPROGRESS || errno == EINTR)) { t.fd = fd; return true; }
        close(fd);
    }
    return false;
}

// Splits a line on tabs into at most 3 fields. Returns false for blank/comment lines.
bool split_target_line(std::string line, std::string* id, std::string* hosts, std::string* port) {
    while (!line.empty() && (line.back() == '\n' || line.back() == '\r' || line.back() == ' ' || line.back() == '\t'))
        line.pop_back();
    size_t p = 0;
    while (p < line.size() && (line[p] == ' ' || line[p] == '\t')) p++;
    if (p >= line.size() || line[p] == '#') return false;
    size_t t1 = line.find('\t', p);
    if (t1 == std::string::npos) return false;
    size_t t2 = line.find('\t', t1 + 1);
    if (t2 == std::string::npos) return false;
    *id = line.substr(p, t1 - p);
    *hosts = line.substr(t1 + 1, t2 - t1 - 1);
    *port = line.substr(t2 + 1);
    return !id->empty() && !hosts->empty() && !port->empty();
}

}  // namespace

int run_tcpingm(int argc, char* argv[]) {
    const char* name = argc > 0 ? argv[0] : "tcpingm";
    if (argc < 2) {
        fprintf(stderr, "Usage: %s <list-file> [timeout_ms] [concurrency]\n", name);
        return 2;
    }
    long timeout_ms = kDefaultTimeoutMs;
    long conc = 16;
    if (argc > 2) {
        char* end = nullptr;
        long v = strtol(argv[2], &end, 10);
        if (end && !*end && v >= 1) timeout_ms = v > 60000 ? 60000 : v;
    }
    if (argc > 3) {
        char* end = nullptr;
        long v = strtol(argv[3], &end, 10);
        if (end && !*end && v >= 1) conc = v > 64 ? 64 : v;
    }

    std::vector<BatchTarget> ts;
    FILE* f = fopen(argv[1], "re");
    if (!f) { fprintf(stderr, "cannot read %s\n", argv[1]); return 2; }
    char line[2048];
    while (fgets(line, sizeof line, f)) {
        std::string id, hosts, port;
        if (!split_target_line(line, &id, &hosts, &port)) continue;
        char* end = nullptr;
        long p = strtol(port.c_str(), &end, 10);
        if (!end || *end || p < 1 || p > 65535) continue;
        BatchTarget t;
        t.id = id;
        for (size_t pos = 0; pos <= hosts.size();) {
            size_t comma = hosts.find(',', pos);
            if (comma == std::string::npos) comma = hosts.size();
            std::string host = hosts.substr(pos, comma - pos);
            pos = comma + 1;
            if (host.size() > 2 && host.front() == '[' && host.back() == ']') host = host.substr(1, host.size() - 2);
            if (host.empty()) continue;
            Addr a;
            if (parse_ip(host, (uint16_t)p, &a)) t.addrs.push_back(a);
        }
        ts.push_back(std::move(t));
    }
    fclose(f);

    // Root mode: drop to xray's uid before the first socket (same as tcping).
    if (geteuid() == 0) {
        const gid_t inet = 3003;   // AID_INET
        (void)!setgroups(1, &inet);
        (void)!setresuid(MV_XRAY_UID, MV_XRAY_UID, MV_XRAY_UID);
    }

    // Wait, in flight, finished. A target with no usable address is finished at once.
    std::vector<uint8_t> state(ts.size(), 0);      // 0 = waiting, 1 = in poll, 2 = done
    size_t active = 0;
    for (;;) {
        while (active < (size_t)conc) {
            size_t i = 0;
            for (; i < ts.size(); i++) if (state[i] == 0) break;
            if (i == ts.size()) break;
            if (batch_start(ts[i], timeout_ms)) { state[i] = 1; active++; }
            else { state[i] = 2; }
        }
        if (active == 0) break;

        std::vector<pollfd> pf;
        std::vector<size_t> pi;
        int64_t soonest = INT64_MAX;
        for (size_t i = 0; i < ts.size(); i++) {
            if (state[i] != 1) continue;
            pf.push_back({ts[i].fd, POLLOUT, 0});
            pi.push_back(i);
            if (ts[i].deadline < soonest) soonest = ts[i].deadline;
        }
        int64_t now = now_us();
        int left = soonest <= now ? 0 : (int)((soonest - now + 999) / 1000);
        int pr = poll(pf.data(), pf.size(), left);
        if (pr < 0 && errno == EINTR) continue;
        if (pr > 0) {
            for (size_t k = 0; k < pf.size(); k++) {
                if (!pf[k].revents) continue;
                BatchTarget& t = ts[pi[k]];
                int err = 0;
                socklen_t len = sizeof err;
                if (getsockopt(t.fd, SOL_SOCKET, SO_ERROR, &err, &len) < 0) err = errno ? errno : 1;
                close(t.fd);
                t.fd = -1;
                active--;
                if (err == 0) {
                    t.ms = elapsed_ms(t.start);
                    state[pi[k]] = 2;
                } else if (batch_start(t, timeout_ms)) {
                    active++;
                } else {
                    state[pi[k]] = 2;
                }
            }
        }
        // Whatever is still open past its own deadline has failed (a connect() that
        // never completes says nothing about the server; the handshake timed out).
        now = now_us();
        for (size_t i = 0; i < ts.size(); i++) {
            if (state[i] != 1 || now < ts[i].deadline) continue;
            close(ts[i].fd);
            ts[i].fd = -1;
            ts[i].ms = -1;
            state[i] = 2;
            active--;
        }
    }

    for (const BatchTarget& t : ts) printf("%s\t%lld\n", t.id.c_str(), t.ms);
    return 0;
}
