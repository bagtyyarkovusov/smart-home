import { DoorNode, ItemNode, LevelNode, WallNode, WindowNode } from '@pascal-app/core'
import { balcony } from './balcony.mjs'
import { furnitureById } from '../furniture-catalog.mjs'
import { planGeometry, rooms, sampleLayout } from './model.mjs'

const zone = (id,name,english,x,z,w,d) => ({id,name,english,x,z,w,d})
const existing = id => rooms.find(r=>r.id===id)
export const storeys = [
  [existing('living'),existing('kitchen'),{...existing('bath'),x:8.8,z:2.6},
    zone('foyer','门厅','Foyer',0,4,3,4.2),zone('dining','餐厅','Dining',3,5.2,5,3),
    zone('laundry','洗衣房','Laundry',8,5.2,3.4,3),
    zone('hall','过道','Hall',3,4,5.8,1.2),zone('access','楼梯间','Landing',8,1.6,3.4,1),
    zone('passage','走廊','Passage',8,2.6,.8,1.4),zone('link','走廊','Passage',8.8,5,2.6,.2)],
  [{...existing('study'),d:balcony.z-existing('study').z},existing('bedroom'),{...existing('guest'),d:3},
    zone('suite','儿童房','Kids room',0,0,4.8,4),zone('ensuite','主卫','Ensuite',4.8,0,3.2,4),
    zone('wardrobe','衣帽间','Wardrobe',9,2.6,2.4,2.6),balcony,
    zone('hall','过道','Hall',3,4,5,1.2),zone('access','楼梯间','Landing',8,1.6,3.4,1),
    zone('passage','走廊','Passage',8,2.6,1,2.6)],
]
export const utilityRoom = id => ['access','hall','link','passage'].includes(id)
export const isVilla = nodes => nodes.level_demo?.metadata?.havenVersion===3 && !!nodes.level_upper

// Project the stock doorway onto the terrace in older saved villas. Keep IDs
// and preserve other edits, including a doorway the resident moved or resized.
export function upgradeBalconyAccess(scene) {
  const { nodes } = scene
  if (!isVilla(nodes)) return scene
  const wall = nodes.wall_dashboard_7, door = nodes.door_dashboard_7
  if (wall?.type !== 'wall' || wall.parentId !== 'level_upper' ||
      wall.children?.length !== 1 || wall.children[0] !== door?.id ||
      wall.start[0] !== 0 || wall.start[1] !== 7 || wall.end[0] !== 3 || wall.end[1] !== 7 ||
      door.type !== 'door' || door.parentId !== wall.id || door.wallId !== wall.id ||
      door.width !== .84 || door.height !== 2.08 || door.openingKind !== 'door' ||
      door.position[0] !== balcony.door.x || door.position[1] !== 0 || door.position[2] !== 0) {
    return scene
  }
  return {...scene, nodes:{...nodes,
    [wall.id]:{...wall,start:[0,balcony.z],end:[3,balcony.z]},
    [door.id]:{...door,width:balcony.door.width,height:balcony.door.height,openingKind:'opening'},
  }}
}

// Reuse the established furniture, wall mounts and IDs.
export function villaLayout() {
  const doc = sampleLayout()
  const nodes = doc.scene.nodes
  const ground = nodes.level_demo
  ground.name='Ground floor'
  ground.metadata.havenVersion=3
  const upper = LevelNode.parse({id:'level_upper',level:1,baseElevation:balcony.elevation,
    parentId:'building_demo',name:'Upper floor',children:[]})
  nodes[upper.id]=upper
  nodes.building_demo.children.push(upper.id)
  const upperWalls = [3,7,8,10,12,15,16,17,18,19]
  const upperItems = [8,9,10,11,12,15,16,20,21,22,23,24,25,29]
  for(const i of upperWalls) nodes['wall_dashboard_'+i].parentId=upper.id
  for(const i of upperItems) nodes['item_dashboard_'+i].parentId=upper.id
  for(const i of [26,27,28]) {
    const item=nodes['item_dashboard_'+i]
    item.position[0]+=.8
    item.position[2]+=1
  }
  function segment(level,id,start,end,door,window) {
    const key='wall_dashboard_'+id
    const children=[]
    if(door) children.push(DoorNode.parse({id:'door_dashboard_'+id,parentId:key,wallId:key,
      position:[door,0,0],width:id===7?balcony.door.width:.84,height:id===7?balcony.door.height:2.08,
      openingKind:id===7?'opening':undefined,swingAngle:1.35}))
    if(window) children.push(WindowNode.parse({id:'window_dashboard_'+id,parentId:key,wallId:key,
      position:[window,1.245,0],width:id===5?.74:1.55,height:.87,columnRatios:[.5,.5]}))
    nodes[key]=WallNode.parse({id:key,parentId:level.id,start,end,height:2.7,thickness:.13,
      children:children.map(o=>o.id)})
    for(const child of children) nodes[child.id]=child
  }
  // The north-east bay remains open to the stairs on both levels.
  const lower=[
    [4,[8,0],[8,4]], [5,[8.8,2.6],[11.4,2.6],0,1.77],
    [6,[11.4,2.6],[11.4,5]], [13,[8.8,2.6],[8.8,5],1.85],
    [14,[8.8,5],[11.4,5]], [30,[0,4],[0,8.2],0,2],
    [31,[0,8.2],[8,8.2],0,5.6], [32,[8,8.2],[11.4,8.2],0,1.7],
    [33,[11.4,5],[11.4,8.2]], [34,[8,5.2],[8,8.2],1.02],
    [35,[8,5.2],[11.4,5.2]], [36,[8,0],[11.4,0]], [37,[11.4,0],[11.4,2.6]],
    [38,[0,4],[3,4],1.62],
  ]
  const higher=[
    [19,[8,8.2],[11.4,8.2]],[18,[11.4,5.2],[11.4,8.2],0,1.43],
    [7,[0,balcony.z],[3,balcony.z],balcony.door.x], [40,[0,0],[0,4],0,1.5], [41,[0,0],[4.8,0],0,2.5],
    [42,[4.8,0],[8,0],0,1.8],[43,[4.8,0],[4.8,4]], [44,[8,0],[8,4]],
    [45,[3,4],[4.8,4],.87],[46,[4.8,4],[8,4],.85], [47,[8,0],[11.4,0]],
    [48,[11.4,0],[11.4,5.2]],[49,[9,2.6],[9,5.2],1.34],[50,[9,2.6],[11.4,2.6]],
  ]
  delete nodes.door_dashboard_14
  for(const row of lower) segment(ground,...row)
  for(const row of higher) segment(upper,...row)
  const extras=[
    [ground,'demo-dining-table',5.55,6.51],[ground,'demo-chair',5.55,5.78],
    [ground,'demo-chair',5.55,7.25,Math.PI],[ground,'demo-chair',4.53,6.51,Math.PI/2],
    [ground,'demo-chair',6.57,6.51,-Math.PI/2],[ground,'demo-foliage',7.44,7.62],
    [ground,'bench',.46,5.64,Math.PI/2],[ground,'demo-foliage',.59,7.59],
    [ground,'demo-sideboard',1.83,7.85,Math.PI],[ground,'demo-basin',11.02,6.34,-Math.PI/2],
    [ground,'demo-laundry',9.92,5.7],[ground,'demo-foliage',10.7,7.65],
    [upper,'demo-single-bed',1.07,1.51],[upper,'rug',2.49,2.05],
    [upper,'demo-desk',3.63,.53],[upper,'demo-chair',3.63,1.24,Math.PI],
    [upper,'demo-foliage',.62,3.35],[upper,'demo-bookcase',4.45,2.59,-Math.PI/2],
    [upper,'demo-shower',7.41,.6],[upper,'demo-basin',7.62,2.37,-Math.PI/2],
    [upper,'demo-toilet',5.48,.48],[upper,'demo-foliage',5.39,1.81],
    [upper,'demo-wardrobe',10.22,3.02],[upper,'bench',10.25,4.65],
    [upper,'demo-foliage',.53,7.58],[upper,'stool',2.49,7.6],
  ]
  extras.forEach(([level,key,x,z,yaw=0],index)=>{
    const id='item_villa_'+index, asset=furnitureById(key)
    nodes[id]=ItemNode.parse({id,parentId:level.id,name:asset.name,asset,position:[x,0,z],rotation:[0,yaw,0]})
  })
  for(const level of [ground,upper]) {
    level.children=Object.values(nodes).filter(n=>n.parentId===level.id).map(n=>n.id)
  }
  return doc
}

export function floorPlans(doc) {
  const nodes=upgradeBalconyAccess(doc.scene).nodes
  if(!isVilla(nodes)) return [planGeometry(doc)]
  return [nodes.level_demo,nodes.level_upper].map((level,index)=>{
    const entries=Object.entries(nodes).filter(([,n])=>n.id===level.id ||
      n.parentId===level.id || nodes[n.parentId]?.parentId===level.id)
    const geometry=planGeometry({scene:{nodes:Object.fromEntries(entries)}})
    return {...geometry,x:index?balcony.x:0,z:0,w:index?balcony.w:11.4,d:index?balcony.z+balcony.d:8.2,
      sample:true,expanded:true,
      rooms:storeys[index],level:index,levelId:level.id}
  })
}
