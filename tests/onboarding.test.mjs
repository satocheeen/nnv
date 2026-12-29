import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSetup, buildInitialNetwork } from '../src/app/_components/onboarding/setupModel.ts';

const relation = (id, target, reverse) => ({
    id, name: id, type: 'relation',
    relation: { data_source_id: target, ...(reverse ? { dual_property: { synced_property_id: reverse, synced_property_name: reverse } } : {}) },
});
const db = (id, ...properties) => ({ id, name: id, icon: null, properties: [{ id: 'name', name: 'Name', type: 'title' }, ...properties] });
const projects = db('projects', relation('tasks', 'tasks', 'project'), relation('missing', 'private'));
const tasks = db('tasks', relation('project', 'projects', 'tasks'), relation('members', 'members'), { id: 'category', name: 'Category', type: 'select', select: { options: [] } });
const members = db('members');
const sources = [projects, tasks, members];
const toTasks = { dbId: 'projects', propertyId: 'tasks' };
const toMembers = { dbId: 'tasks', propertyId: 'members' };

test('root only shows available and inaccessible relation candidates', () => {
    const result = resolveSetup(sources, 'projects', []);
    assert.deepEqual(result.dbList.map(db => db.id), ['projects']);
    assert.deepEqual(result.candidates.map(r => [r.name, r.available]), [['tasks', true], ['missing', false]]);
});
test('multi-hop relations are discovered and stored in root order; reciprocal properties displayed once', () => {
    const result = resolveSetup(sources, 'projects', [toMembers, toTasks, { dbId: 'tasks', propertyId: 'project' }]);
    assert.deepEqual(result.dbList.map(db => db.id), ['projects', 'tasks', 'members']);
    assert.deepEqual(result.relations.map(r => r.key), [toTasks, toMembers]);
    assert.equal(result.candidates.filter(r => r.sourceId === 'tasks' && r.name === 'project').length, 0);
    const network = buildInitialNetwork('workspace', sources, 'projects', [toTasks, toMembers]);
    assert.equal(network.workspaceId, 'workspace');
    assert.equal(network.relationList.length, 2);
    assert.deepEqual(network.relationList[0].to, { dbId: 'tasks', propertyId: 'project' });
    assert.equal(network.dbList[1].properties.some(p => p.id === 'category'), false);
    assert.equal(network.dbList[1].properties.some(p => p.type === 'title'), true);
});
test('deselecting an upstream relation drops orphaned sources and relations', () => {
    const result = resolveSetup(sources, 'projects', [toMembers]);
    assert.deepEqual(result.dbList.map(db => db.id), ['projects']);
    assert.deepEqual(result.relations, []);
});
test('missing permission cannot be saved; reauthorizing makes the relation available', () => {
    const blocked = resolveSetup([projects], 'projects', [toTasks]);
    assert.equal(blocked.candidates[0].available, false);
    assert.deepEqual(blocked.relations, []);
    const granted = resolveSetup([projects, tasks], 'projects', [toTasks]);
    assert.equal(granted.relations.length, 1);
});
test('no relation or self-reference is supported, invalid root rejected', () => {
    assert.equal(buildInitialNetwork('workspace', sources, 'members', []).relationList.length, 0);
    assert.equal(buildInitialNetwork('workspace', sources, 'unknown', []), undefined);
    const notes = db('notes', relation('related', 'notes'));
    const network = buildInitialNetwork('workspace', [notes], 'notes', [{ dbId: 'notes', propertyId: 'related' }]);
    assert.equal(network.dbList.length, 1);
    assert.equal(network.relationList.length, 1);
});
