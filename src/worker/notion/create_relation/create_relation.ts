import type { CreateRelationParam } from '@/shared/api/create_relation/types';
import { updateRelation } from '../updateRelation';

export async function createRelation(token: string, param: CreateRelationParam) {
    const id = await updateRelation(token, param, true);
    return { result: 'ok', id };
}
