import type { CommandRepository } from '@/core/application/commands';
import type { SqlConnection } from '@/core/application/ports';

export class SqlCommandRepository implements CommandRepository {
  constructor(protected readonly sql: SqlConnection) {}

  receipt(id: string) {
    return this.sql.first<{ type: string; hash: string; result: string }>(
      'SELECT command_type AS type, payload_sha256 AS hash, result_json AS result FROM command_receipts WHERE command_id = ?',
      [id],
    );
  }

  async saveReceipt(id: string, type: string, hash: string, result: string, now: string) {
    await this.sql.run('INSERT INTO command_receipts VALUES (?, ?, ?, ?, ?)', [
      id,
      type,
      hash,
      result,
      now,
    ]);
  }
}
