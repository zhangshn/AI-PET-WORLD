import {isPointInPolygon} from '../../../../world/spatial/spatial-geometry.ts'

// Use the same native pixel centres, rectangle edges and collision precedence
// as the committed natural-world spatial query. This is an overlay only.
export function inspectPixel(map,pixel){
  const center={x:pixel.x+.5,y:pixel.y+.5}
  const inside=points=>isPointInPolygon(center,{points})
  return {
    terrain:map.terrain.filter(t=>inside(t.points)).map(t=>t.kind),
    objects:map.objects.filter(o=>center.x>=o.x&&center.y>=o.y&&center.x<o.x+o.width&&center.y<o.y+o.height),
    movement:map.collision.some(inside)?'blocked':map.walkable.some(inside)?'walkable':'outside',
  }
}

export function roadChanges(current,prior){
  const paths=m=>m.terrain.filter(t=>t.kind==='path_ground')
  const old=paths(prior),now=paths(current)
  if(old.length!==now.length||old.some((p,i)=>p.points.length!==now[i].points.length))return null
  return now.flatMap((p,i)=>p.points.flatMap((to,index)=>{
    const from=old[i].points[index]
    return to.x===from.x&&to.y===from.y?[]:[{from,to,index}]
  }))
}
