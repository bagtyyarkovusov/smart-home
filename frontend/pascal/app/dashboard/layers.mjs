export function measurements(layer, rooms, devices, climate, data, en) {
  const labels={}
  if (!layer) return labels
  for (const room of rooms) {
    const list=devices.filter(d=>d.room===room.id)
    const env=climate?.[room.id]
    const lights=list.filter(d=>d.type==='Light')
    const presence=list.find(d=>d.type==='Sensor')
    const set=(value,color)=>{labels[room.id]={value,color}}
    if (layer==='temperature' && env && !env.offline) set(env.temperature.toFixed(1)+'°C',env.temperature>26?'#ff967d':env.temperature<21?'#87c2ff':'#ffd18d')
    if (layer==='humidity' && env && !env.offline) set(Math.round(env.humidity)+'%',env.humidity>65?'#7385ee':'#80d6ef')
    if (layer==='power' && list.length && data) {
      const w=list.reduce((sum,d)=>sum+(data.watts[d.id]||0),0)
      set(Math.round(w)+' W',w>100?'#ff986d':'#ffdd85')
    }
    if (layer==='lights' && lights.length) {
      const brightness=lights.reduce((n,d)=>n+(d.active?d.brightness??100:0),0)/lights.length
      set(Math.round(brightness)+'%',brightness?'#ffdf83':'#b6c1de')
    }
    if (layer==='presence' && presence) set(presence.active?(en?'Occupied':'有人'):(en?'Vacant':'无人'),presence.active?'#efb991':'#bdc5da')
    if (layer==='security' && env) set(env.offline?(en?'Offline':'离线'):(en?'Online':'在线'),env.offline?'#ff9c80':'#bac9dd')
  }
  return labels
}
