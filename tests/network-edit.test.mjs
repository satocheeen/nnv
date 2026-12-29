import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveNetworkEdit, initialEditDraft, applyNetworkEdit } from '../src/app/_components/setting/editNetworkModel.ts';

const key = (dbId, propertyId) => ({ dbId, propertyId });
const relation = (id, target, reverse) => ({ id, name:id, type:'relation', relation:{ data_source_id:target, ...(reverse ? { dual_property:{ synced_property_id:reverse, synced_property_name:reverse } } : {}) } });
const prop = (id,type) => ({id,name:id,type,...(type === 'select' ? {select:{options:[]}} : {})});
const db = (id, properties, nodeStyle) => ({id,name:id,icon:null,properties,nodeStyle});
const project = db('project', [prop('category','select'),prop('url','url'),relation('tasks','task','project')], 'rectangle');
const task = db('task', [relation('project','project','tasks'),prop('status','select')], 'diamond');
const members = db('member',[relation('tasks','task','members'),prop('link','url')]);
const newTask = db('task',[prop('status','select'),relation('project','project','tasks'),relation('members','member','tasks')]);
const existing = {from:key('project','tasks'),to:key('task','project'),arrowStyle:{from:'none',to:'triangle'}};
const base = {workspaceId:'workspace',dbList:[project,task],relationList:[existing]};
const live = [members,newTask,db('project',[prop('url','url'),prop('new','select'),relation('tasks','task','project'),prop('category','select')])];

test('existing root, relations, arrow style, property precedence and node style stay fixed',()=>{
    const draft=initialEditDraft(base);
    const result=resolveNetworkEdit(base,live,draft);
    assert.deepEqual(result.network.dbList.map(x=>x.id),['project','task']);
    assert.deepEqual(result.network.relationList,[existing]);
    assert.equal(result.network.dbList[0].nodeStyle,'rectangle');
    assert.equal(result.network.dbList[1].nodeStyle,'diamond');
    assert.deepEqual(result.network.dbList[0].properties.map(x=>x.id),['category','url','tasks']);
    assert.equal(result.choices.filter(c=>c.existing).length,1);
    assert.equal(result.choices.filter(c=>!c.existing).length,1);
    assert(!result.unavailable.length);
});
test('append cross-database connection and opt into new link field without replacing existing ones',()=>{
    const draft=initialEditDraft(base);
    const candidate=resolveNetworkEdit(base,live,draft).choices.find(c=>!c.existing);
    draft.relations.push(candidate.definition.from);draft.properties.push(key('member','link'));
    const result=resolveNetworkEdit(base,live,draft);
    assert.deepEqual(result.network.dbList.map(x=>x.id),['project','task','member']);
    assert.equal(result.network.relationList.length,2);
    assert.deepEqual(result.network.relationList[0],existing);
    assert.equal(result.network.dbList[2].properties.some(p=>p.id==='link'),true);
});
test('inaccessible original source or relation remains selected, not silently removed',()=>{
    const draft=initialEditDraft(base);
    const result=resolveNetworkEdit(base,[live[2]],draft);
    assert.deepEqual(result.network.relationList,[existing]);
    assert.deepEqual(result.unavailable,['task']);
    assert.equal(result.unavailableRelations.length,1);
    assert.equal(result.choices.find(c=>c.existing).available,false);
});
test('explicitly deselecting connection removes disconnected source but retains root and separately saved source',()=>{
    const prior={...base,dbList:[...base.dbList,db('orphan',[])]};
    const draft=initialEditDraft(prior);draft.relations=[];
    const result=resolveNetworkEdit(prior,[...live,db('orphan',[])],draft);
    assert.deepEqual(result.network.dbList.map(x=>x.id),['project','orphan']);
    assert.deepEqual(result.removed.map(x=>x.id),['task']);
    assert.deepEqual(result.network.relationList,[]);
});
test('apply keeps dataset identity, node positions, cached thumbnails and selected edges; removes only deselected fields/sources',()=>{
    const item={id:'p',name:'P',imageBase64:'img',imageGotFlag:true,filterPropertyValue:{category:['c'],other:['o']},urlPropertyValue:{url:'https://example.test',removed:'x'},url:'https://example.test',lastEditedTime:'now'};
    const old={id:'old',name:'Existing graph',networkDefine:base,dataMap:{project:{id:'project',items:[item]},task:{id:'task',items:[]}},positionMap:{project:{p:{x:123,y:456}},task:{q:{x:100,y:200}}},edges:[{def:existing,from:'p',to:'q'}]};
    const next=resolveNetworkEdit(base,live,initialEditDraft(base)).network;
    const merged=applyNetworkEdit(old,next);
    assert.equal(merged.id,old.id);assert.equal(merged.name,old.name);
    assert.deepEqual(merged.positionMap,old.positionMap);
    assert.equal(merged.dataMap.project.items[0].imageBase64,'img');
    assert.deepEqual(merged.dataMap.project.items[0].urlPropertyValue,{url:'https://example.test'});
    assert.equal(merged.edges.length,1);
    const removed=applyNetworkEdit(old,{...next,dbList:[next.dbList[0]],relationList:[]});
    assert(!removed.dataMap.task);assert.equal(removed.edges.length,0);
    assert.deepEqual(removed.positionMap,old.positionMap);
    assert.equal(old.dataMap.project.items[0].urlPropertyValue.removed,'x');
});
