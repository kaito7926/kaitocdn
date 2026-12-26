export type Item = { key: string; bytes: number; modified: string };
export type Meta = { type: string; name: string; sha256: string };
export interface Store {
  list(
    cursor?: string,
    prefix?: string,
  ): Promise<{ items: Item[]; cursor?: string }>;
  read(key: string, size: number): Promise<Buffer>;
  head(key: string): Promise<(Meta & { bytes: number }) | null>;
  create(key: string, data: Buffer, meta: Meta): Promise<boolean>;
  remove(key: string): Promise<void>;
}
