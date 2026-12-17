import type { RemoveRelationParam } from '@/shared/api/remove_relation/types';
import { updateRelation } from '../updateRelation';

export async function removeRelation(token: string, param: RemoveRelationParam) {
    await updateRelation(token, param, false);
}
