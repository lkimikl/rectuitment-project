import { MongoClient, ObjectId, MongoServerError } from 'mongodb';
import type { Filter, WithId, Document } from 'mongodb';
import { Problem, identifier, checkTransition } from './domain.ts';

function toView({ _id, ...data }: WithId<Document>) {
  return { id: _id.toHexString(), ...data };
}

export async function openStore(service: string, uri: string) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
  await client.connect();
  try {
    const db = client.db(service);
    const items = db.collection(service);
    if (service === 'applications') {
      await items.createIndex({ resumeId: 1, vacancyId: 1 }, { unique: true });
      await items.createIndex({ status: 1, createdAt: -1 });
    } else {
      await items.createIndex({ archived: 1, updatedAt: -1 });
    }

    async function get(id: unknown) {
      const row = await items.findOne({ _id: new ObjectId(identifier(id)) });
      if (!row) throw new Problem(404, 'Запись не найдена');
      return toView(row);
    }

    return {
      async health() { await db.command({ ping: 1 }); },
      close: () => client.close(),
      get,
      async list(filter: Filter<Document>, sortBy: 'updatedAt' | 'createdAt') {
        return (await items.find(filter).sort({ [sortBy]: -1, _id: -1 }).limit(200).toArray()).map(toView);
      },
      async insert(data: Document) {
        try {
          const result = await items.insertOne(data);
          return toView({ ...data, _id: result.insertedId });
        } catch (error) {
          if (error instanceof MongoServerError && error.code === 11000) {
            throw new Problem(409, 'Отклик для этой пары уже существует');
          }
          throw error;
        }
      },
      async updateActive(id: string, changes: Document) {
        const updated = await items.findOneAndUpdate(
          { _id: new ObjectId(identifier(id)), archived: false },
          { $set: { ...changes, updatedAt: new Date().toISOString() } },
          { returnDocument: 'after' }
        );
        if (!updated) {
          await get(id);
          throw new Problem(409, 'Запись уже в архиве');
        }
        return toView(updated);
      },
      async changeStatus(id: string, next: string) {
        const _id = new ObjectId(identifier(id));
        const current = await items.findOne({ _id });
        if (!current) throw new Problem(404, 'Отклик не найден');
        checkTransition(current.status, next);
        const updated = await items.findOneAndUpdate(
          { _id, status: current.status },
          { $set: { status: next, updatedAt: new Date().toISOString() } },
          { returnDocument: 'after' }
        );
        if (!updated) throw new Problem(409, 'Статус изменился. Обновите список');
        return toView(updated);
      },
      async saveMatch(id: string, match: { fitPercent: number | null; experienceMatchPercent: number | null }) {
        const updated = await items.findOneAndUpdate(
          { _id: new ObjectId(identifier(id)) },
          { $set: { ...match, updatedAt: new Date().toISOString() } },
          { returnDocument: 'after' }
        );
        if (!updated) throw new Problem(404, 'Отклик не найден');
        return toView(updated);
      }
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}
