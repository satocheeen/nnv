import { isFullPage } from '@notionhq/client';
import type { GetSingleDataParam, GetSingleDataResult } from '@/shared/api/get_singledata/types';
import { createNotionClient } from '../client';
import { createItem } from '../get_data/get_data';
import { isRelationTruncated, readRelationIds } from '../relationValues';

export async function getSingleData(token: string, param: GetSingleDataParam): Promise<GetSingleDataResult> {
    const notion = createNotionClient(token);
    const page = await notion.pages.retrieve({ page_id: param.id });
    if (!isFullPage(page) || page.parent.type !== 'data_source_id' || page.parent.data_source_id !== param.dbDefine.id) {
        throw new Error('Page does not belong to the selected data source');
    }

    const item = createItem(param.dbDefine, page);
    if (item.hasMoreRelations) {
        for (const property of Object.values(page.properties)) {
            if (property.type !== 'relation' || !isRelationTruncated(property)) continue;
            const relation = item.relations.find((value) => value.relColId === property.id);
            if (relation) relation.ids = await readRelationIds(notion, page.id, property);
        }
        item.hasMoreRelations = false;
    }
    return { item };
}
