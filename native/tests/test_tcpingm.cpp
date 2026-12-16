// Host test for tcpingm (batch TCPing): a listening port answers, a closed port
// and an unparsable line fail, and a dozen unreachable targets finish inside one
// timeout instead of a dozen of them — the whole point of the batch.
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

int run_tcpingm(int argc, char* argv[]);

static int fails = 0;
static void check(bool ok, const char* what) {
    printf("%s %s\n", ok ? "ok  " : "FAIL", what);
    if (!ok) fails++;
}

static int listen_loopback(int* port) {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    sockaddr_in a{};
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (bind(fd, (sockaddr*)&a, sizeof a) != 0) { perror("bind"); exit(2); }
    socklen_t l = sizeof a;
    getsockname(fd, (sockaddr*)&a, &l);
    *port = ntohs(a.sin_port);
    listen(fd, 64);
    return fd;
}

int main() {
    int open_port = 0, closed_port = 0;
    int lfd = listen_loopback(&open_port);
    int tfd = socket(AF_INET, SOCK_STREAM, 0);
    sockaddr_in a{};
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    bind(tfd, (sockaddr*)&a, sizeof a);
    socklen_t l = sizeof a;
    getsockname(tfd, (sockaddr*)&a, &l);
    closed_port = ntohs(a.sin_port);
    close(tfd);

    const char* path = "/tmp/mv_tcpingm_test.txt";
    FILE* f = fopen(path, "w");
    fprintf(f, "# comment\n\n");
    fprintf(f, "open\t127.0.0.1\t%d\n", open_port);
    fprintf(f, "closed\t127.0.0.1\t%d\n", closed_port);
    fprintf(f, "v6first\t::1,127.0.0.1\t%d\n", open_port);
    fprintf(f, "badport\t127.0.0.1\t99999\n");
    for (int i = 0; i < 12; i++) fprintf(f, "hole%d\t198.51.100.1\t81\n", i);
    fclose(f);

    // Run into a pipe so the result lines can be checked without touching stdout.
    int pipefd[2];
    if (pipe(pipefd) != 0) return 2;
    fflush(stdout);
    int saved = dup(1);
    dup2(pipefd[1], 1);
    close(pipefd[1]);
    std::vector<std::string> args = {"tcpingm", path, "400", "16"};
    std::vector<char*> av;
    for (auto& s : args) av.push_back(&s[0]);
    using clk = std::chrono::steady_clock;
    auto t0 = clk::now();
    int rc = run_tcpingm((int)av.size(), av.data());
    fflush(stdout);
    auto wall = std::chrono::duration_cast<std::chrono::milliseconds>(clk::now() - t0).count();
    dup2(saved, 1);
    close(saved);

    std::string out;
    char buf[512];
    ssize_t n;
    while ((n = read(pipefd[0], buf, sizeof buf)) > 0) out.append(buf, (size_t)n);
    close(pipefd[0]);

    auto result = [&](const char* id) -> long long {
        std::string key = std::string(id) + "\t";
        size_t p = out.find(key);
        if (p == std::string::npos) return -99;
        return strtoll(out.c_str() + p + key.size(), nullptr, 10);
    };

    check(rc == 0, "exit code 0");
    check(result("open") >= 1, "listening port times >= 1ms");
    check(result("closed") == -1, "closed port fails (-1)");
    check(result("v6first") >= 1, "address list is tried in order");
    check(result("badport") == -99, "a line with a bad port is skipped");
    check(out.find("hole11") != std::string::npos, "every target is reported");
    // 12 x 400ms run back to back would be 4.8s; all at once is a bit over one timeout.
    check(wall < 2400, "batch runs in parallel (wall time under 6 timeouts)");
    printf("wall=%lldms\n", (long long)wall);
    close(lfd);
    if (fails) { printf("%d FAILED\n", fails); return 1; }
    printf("all passed\n");
    return 0;
}
