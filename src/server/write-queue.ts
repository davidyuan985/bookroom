import { HttpError } from "./errors";
export class BoundedQueue {
  private active = false;
  private waiting: {
    start: () => void;
    reject: (e: unknown) => void;
    timer: ReturnType<typeof setTimeout>;
  }[] = [];
  constructor(
    private readonly maxWaiting = 20,
    private readonly waitMs = 5000,
  ) {}
  run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active && this.waiting.length >= this.maxWaiting)
      return Promise.reject(
        new HttpError(503, "请求繁忙，请稍后重试", { "Retry-After": "2" }),
      );
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.active = true;
        Promise.resolve()
          .then(work)
          .then(resolve, reject)
          .finally(() => {
            const next = this.waiting.shift();
            if (next) {
              clearTimeout(next.timer);
              next.start();
            } else this.active = false;
          });
      };
      if (!this.active) {
        start();
        return;
      }
      const item = {
        start,
        reject,
        timer: setTimeout(() => {
          const index = this.waiting.indexOf(item);
          if (index >= 0) {
            this.waiting.splice(index, 1);
            reject(
              new HttpError(503, "等待超时，请稍后重试", {
                "Retry-After": "2",
              }),
            );
          }
        }, this.waitMs),
      };
      this.waiting.push(item);
    });
  }
}
