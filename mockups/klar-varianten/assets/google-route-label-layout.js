const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const expand=(box,gap)=>({left:box.left-gap,right:box.right+gap,top:box.top-gap,bottom:box.bottom+gap});

// Clip a line to a rectangle, including lines whose endpoints are offscreen.
function clip(a,b,box){
  let lo=0,hi=1;const dx=b.x-a.x,dy=b.y-a.y;
  for(const [p,q] of [[-dx,a.x-box.left],[dx,box.right-a.x],[-dy,a.y-box.top],[dy,box.bottom-a.y]]){
    if(p===0){if(q<0)return null;continue;}
    const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return null;
  }
  return [{x:a.x+lo*dx,y:a.y+lo*dy},{x:a.x+hi*dx,y:a.y+hi*dy}];
}

export function placeRouteLabels({paths,sizes,width,height,obstacles=[],selected=0}){
  const bounds={left:12,right:width-12,top:12,bottom:height-12};
  const segments=paths.flatMap(path=>path.slice(1).map((point,i)=>[path[i],point])).filter(([a,b])=>Number.isFinite(a.x+a.y+b.x+b.y));
  const placements=paths.map(()=>null),blocked=obstacles.map(box=>expand(box,7));
  // Prioritize the selected label if a small viewport cannot fit every label.
  const order=paths.map((_,i)=>i).sort((a,b)=>(b===selected)-(a===selected));
  for(const index of order){
    const size=sizes[index];if(!size||size.width<=0||size.height<=0)continue;
    const visible=paths[index].slice(1).map((point,i)=>clip(paths[index][i],point,bounds)).filter(Boolean).map(([a,b])=>({a,b,length:Math.hypot(b.x-a.x,b.y-a.y)})).filter(segment=>segment.length>0);
    const length=visible.reduce((total,segment)=>total+segment.length,0);if(!length)continue;
    const fractions=[.3+index*.13,.5,.2,.8,.1,.9,.4,.6,.05,.95];
    const anchors=fractions.map(fraction=>{
      let distance=Math.min(.95,fraction)*length;
      for(const segment of visible){
        if(distance<=segment.length){const t=distance/segment.length;return {x:segment.a.x+(segment.b.x-segment.a.x)*t,y:segment.a.y+(segment.b.y-segment.a.y)*t,angle:Math.atan2(segment.b.y-segment.a.y,segment.b.x-segment.a.x)};}
        distance-=segment.length;
      }
      return {...visible.at(-1).b,angle:0};
    });
    candidate:for(const gap of [22,42,72,112,164])for(const anchor of anchors)for(const turn of [Math.PI/2,-Math.PI/2,0,Math.PI,Math.PI/4,-Math.PI/4,3*Math.PI/4,-3*Math.PI/4]){
      const angle=anchor.angle+turn,dx=Math.cos(angle),dy=Math.sin(angle);
      const distance=Math.abs(dx)*size.width/2+Math.abs(dy)*size.height/2+gap;
      const x=anchor.x+dx*distance,y=anchor.y+dy*distance;
      const box={left:x-size.width/2,right:x+size.width/2,top:y-size.height/2,bottom:y+size.height/2};
      if(box.left<bounds.left||box.right>bounds.right||box.top<bounds.top||box.bottom>bounds.bottom||blocked.some(other=>overlaps(box,other)))continue;
      const clearance=expand(box,12);
      if(segments.some(([a,b])=>Math.max(a.x,b.x)>=clearance.left&&Math.min(a.x,b.x)<=clearance.right&&Math.max(a.y,b.y)>=clearance.top&&Math.min(a.y,b.y)<=clearance.bottom&&clip(a,b,clearance)))continue;
      const edge={x:Math.max(box.left,Math.min(box.right,anchor.x)),y:Math.max(box.top,Math.min(box.bottom,anchor.y))};
      placements[index]={x,y,anchor:{x:anchor.x,y:anchor.y},edge,box};blocked.push(expand(box,10));break candidate;
    }
  }
  return placements;
}
