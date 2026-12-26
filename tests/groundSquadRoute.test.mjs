import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planGroundSquadRoute } from '../src/groundSquadRoute.mjs';
import { applyExploration } from '../src/spatial.mjs';

const world = JSON.parse(readFileSync(new URL('../content/scenes/meridian.json', import.meta.url), 'utf8'));
const start = {version:1,area:'surface',x:4,y:5,heading:'N',pending:null};
const replay = commands => {
  let state = start;
  for (const type of commands) {
    const result = applyExploration(world,state,{type});
    assert.notEqual(result.event.type,'blocked');
    state=result.state;
  }
  return state;
};

test('one-step ground order uses real spatial commands',() => {
  const commands=planGroundSquadRoute(world,start,{x:4,y:4});
  assert.deepEqual(commands,['forward']);
  assert.deepEqual([replay(commands).x,replay(commands).y],[4,4]);
});

test('pathfinding safely routes around walls and station footprints',() => {
  const commands=planGroundSquadRoute(world,start,{x:2,y:3});
  assert.ok(commands.length>3);
  const final=replay(commands);
  assert.deepEqual([final.x,final.y],[2,3]);
  assert.equal(planGroundSquadRoute(world,start,{x:3,y:2}),null); // wall
  assert.equal(planGroundSquadRoute(world,start,{x:6,y:4}),null); // medical station
  assert.equal(planGroundSquadRoute(world,start,{x:4,y:6}),null); // transporter
});

test('unreachable, invalid and no-op destinations cannot move the squad',() => {
  assert.deepEqual(planGroundSquadRoute(world,start,{x:4,y:5}),[]);
  assert.equal(planGroundSquadRoute(world,start,{x:0,y:0}),null);
  assert.throws(()=>planGroundSquadRoute(world,start,{x:18,y:4}));
  assert.throws(()=>planGroundSquadRoute(world,{...start,area:'bridge'},{x:4,y:4}));
  assert.throws(()=>planGroundSquadRoute(world,{...start,pending:{id:'beam-out',to:'bridge'}},{x:4,y:4}));
});

test('whole-squad reachable set matches the planner and the real replay for every cell',async () => {
  const {reachableGroundSquadCells} = await import('../src/groundSquadRoute.mjs');
  const scene = world.scenes.surface;
  for (const anchor of [start,{...start,x:2,y:3,heading:'E'},{...start,x:14,y:5}]) {
    const reachable = new Set(reachableGroundSquadCells(world,anchor));
    assert.ok(reachable.size > 20, 'real open floor around '+anchor.x+','+anchor.y);
    assert.ok(!reachable.has(anchor.x+','+anchor.y), 'the anchor is not a destination');
    for (let y = 0; y < scene.height; y++) for (let x = 0; x < scene.width; x++) {
      const commands = planGroundSquadRoute(world,anchor,{x,y});
      const plannable = !!commands && commands.length > 0;
      assert.equal(reachable.has(x+','+y), plannable, 'cell '+x+','+y+' from '+anchor.x+','+anchor.y);
      if (plannable) {
        let state = anchor;
        for (const type of commands) {
          const result = applyExploration(world,state,{type});
          assert.notEqual(result.event.type,'blocked','replay to '+x+','+y);
          state = result.state;
        }
        assert.deepEqual([state.x,state.y],[x,y]);
      }
    }
  }
});

test('surface cell path follows the planner grid, adjacent steps only, null when unreachable',async()=>{
  const {groundSurfaceCellPath}=await import('../src/groundSquadRoute.mjs');
  const scene=world.scenes.surface;
  const blocked=new Set([...scene.walls,...scene.objects,...(scene.hostiles??[])].map(p=>p.x+','+p.y));
  const path=groundSurfaceCellPath(world,{x:2,y:3},{x:5,y:4});
  assert.deepEqual(path[0],{x:2,y:3});
  assert.deepEqual(path.at(-1),{x:5,y:4});
  for(let i=1;i<path.length;i++){
    assert.equal(Math.abs(path[i].x-path[i-1].x)+Math.abs(path[i].y-path[i-1].y),1);
    assert.ok(!blocked.has(path[i].x+','+path[i].y));
  }
  // Same length as the planner's forward steps for the same trip.
  const commands=planGroundSquadRoute(world,{...start,x:2,y:3},{x:5,y:4});
  assert.equal(commands.filter(c=>c==='forward').length,path.length-1);
  const wall=scene.walls[0];
  assert.equal(groundSurfaceCellPath(world,{x:2,y:3},wall),null);
  assert.equal(groundSurfaceCellPath(world,wall,{x:5,y:4}),null);
  assert.equal(groundSurfaceCellPath(world,{x:-1,y:3},{x:5,y:4}),null);
  assert.equal(groundSurfaceCellPath(world,{x:2,y:3},{x:scene.width,y:4}),null);
  assert.equal(groundSurfaceCellPath(world,{x:2.5,y:3},{x:5,y:4}),null);
});
