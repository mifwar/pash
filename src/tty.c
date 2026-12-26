#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>

static struct termios g_orig;
static int g_raw = 0;

int32_t pash_tty_enter_raw(void) {
    if (!isatty(STDIN_FILENO)) return -1;
    if (tcgetattr(STDIN_FILENO, &g_orig) != 0) return -1;
    struct termios raw = g_orig;
    raw.c_iflag &= ~(unsigned long)(BRKINT | ICRNL | INPCK | ISTRIP | IXON);
    raw.c_oflag &= ~(unsigned long)(OPOST);
    raw.c_cflag |= (unsigned long)(CS8);
    raw.c_lflag &= ~(unsigned long)(ECHO | ICANON | IEXTEN | ISIG);
    raw.c_cc[VMIN] = 1;
    raw.c_cc[VTIME] = 0;
    if (tcsetattr(STDIN_FILENO, TCSAFLUSH, &raw) != 0) return -1;
    g_raw = 1;
    return 0;
}

void pash_tty_leave_raw(void) {
    if (g_raw) {
        tcsetattr(STDIN_FILENO, TCSAFLUSH, &g_orig);
        g_raw = 0;
    }
}

void pash_tty_size(int32_t *out_rows, int32_t *out_cols) {
    struct winsize ws;
    if (ioctl(STDOUT_FILENO, TIOCGWINSZ, &ws) == 0 && ws.ws_row > 0 && ws.ws_col > 0) {
        *out_rows = (int32_t)ws.ws_row;
        *out_cols = (int32_t)ws.ws_col;
    } else {
        *out_rows = 24;
        *out_cols = 80;
    }
}

/*
 * Key codes:
 *   -1 = EOF / error
 *   0..127 = ASCII byte (9=Tab, 13=Enter, 27=Esc, 127/8=Backspace,
 *            3=Ctrl-C, 4=Ctrl-D, 14=Ctrl-N, 16=Ctrl-P, 18=Ctrl-R, 21=Ctrl-U)
 *   1001 = Up, 1002 = Down, 1003 = Right, 1004 = Left
 */
int32_t pash_tty_read_key(void) {
    uint8_t c = 0;
    ssize_t n = read(STDIN_FILENO, &c, 1);
    if (n <= 0) return -1;
    if (c == 27) {
        struct termios t;
        if (tcgetattr(STDIN_FILENO, &t) == 0) {
            t.c_cc[VMIN] = 0;
            t.c_cc[VTIME] = 1;
            tcsetattr(STDIN_FILENO, TCSANOW, &t);
        }
        uint8_t seq[2] = {0, 0};
        ssize_t n1 = read(STDIN_FILENO, &seq[0], 1);
        ssize_t n2 = (n1 == 1) ? read(STDIN_FILENO, &seq[1], 1) : 0;
        if (tcgetattr(STDIN_FILENO, &t) == 0) {
            t.c_cc[VMIN] = 1;
            t.c_cc[VTIME] = 0;
            tcsetattr(STDIN_FILENO, TCSANOW, &t);
        }
        if (n1 == 1 && n2 == 1 && seq[0] == '[') {
            if (seq[1] == 'A') return 1001;
            if (seq[1] == 'B') return 1002;
            if (seq[1] == 'C') return 1003;
            if (seq[1] == 'D') return 1004;
        }
        return 27;
    }
    return (int32_t)c;
}

int32_t pash_copy_clipboard(const uint8_t *data, int32_t len) {
#ifdef __APPLE__
    FILE *fp = popen("pbcopy", "w");
#else
    FILE *fp = popen("wl-copy 2>/dev/null || xclip -selection clipboard 2>/dev/null", "w");
#endif
    if (!fp) return -1;
    if (len > 0) {
        fwrite(data, 1, (size_t)len, fp);
    }
    return pclose(fp) == 0 ? 0 : -1;
}

/*
 * Run `<pass_bin> insert -m -f <entry_path>` feeding `body` on stdin
 * without invoking a shell and without exposing plaintext in argv.
 */
int32_t pash_pass_insert(const char *pass_bin, const char *entry_path, const uint8_t *body, int32_t body_len) {
    int pipefd[2];
    if (pipe(pipefd) != 0) return -1;
    pid_t pid = fork();
    if (pid < 0) {
        close(pipefd[0]);
        close(pipefd[1]);
        return -1;
    }
    if (pid == 0) {
        close(pipefd[1]);
        dup2(pipefd[0], STDIN_FILENO);
        close(pipefd[0]);
        int devnull = open("/dev/null", O_WRONLY);
        if (devnull >= 0) {
            dup2(devnull, STDOUT_FILENO);
            dup2(devnull, STDERR_FILENO);
            close(devnull);
        }
        char *argv[] = {(char *)pass_bin, "insert", "-m", "-f", (char *)entry_path, NULL};
        execvp(pass_bin, argv);
        _exit(127);
    }
    close(pipefd[0]);
    ssize_t off = 0;
    while (off < body_len) {
        ssize_t w = write(pipefd[1], body + off, (size_t)(body_len - off));
        if (w <= 0) {
            if (errno == EINTR) continue;
            break;
        }
        off += w;
    }
    close(pipefd[1]);
    int status = 0;
    while (waitpid(pid, &status, 0) < 0) {
        if (errno != EINTR) return -1;
    }
    return (WIFEXITED(status) && WEXITSTATUS(status) == 0) ? 0 : -1;
}

uint64_t pash_random_u64(void) {
    uint64_t v = 0;
#ifdef __APPLE__
    arc4random_buf(&v, sizeof(v));
#else
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd >= 0) {
        ssize_t _r = read(fd, &v, sizeof(v));
        (void)_r;
        close(fd);
    }
#endif
    return v;
}
