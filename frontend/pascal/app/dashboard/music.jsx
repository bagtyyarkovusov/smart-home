import { useEffect, useRef, useState } from 'react'
import { Headphones, Music2, Pause, Play, Upload, Volume2, VolumeX } from 'lucide-react'
import './music.css'

const tracks = [
  ['morning', 'Morning piano', '晨间钢琴'],
  ['evening', 'Evening electronic', '暮色电子'],
  ['focus', 'Focus lo-fi', '专注节拍'],
  ['terrace', 'Terrace lounge', '露台轻音乐'],
  ['midnight', 'Midnight rain', '午夜雨声'],
  ['poolside', 'Poolside', '池畔音乐'],
]
const zoneNames = {
  living:['Living room','客厅'], study:['Study','书房'], balcony:['Balcony','阳台'],
}
export const speakerRooms = Object.keys(zoneNames)
const time = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')

export function Music({ language, visible, zone, setZone }) {
  const say = (en, zh) => language === 'en' ? en : zh
  const player = useRef(null)
  const [track, setTrack] = useState('morning')
  const [local, setLocal] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [position, setPosition] = useState(0)
  const [volume, setVolume] = useState(30)
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState('')
  const source = track === 'local' ? local?.url : '/music/' + track + '.mp3'

  useEffect(() => {
    const node = player.current
    node.volume = volume / 100
    node.muted = muted
  }, [volume, muted])
  useEffect(() => () => { if (local) URL.revokeObjectURL(local.url) }, [local])
  useEffect(() => {
    const pause = () => {
      player.current?.pause()
      setPlaying(false)
    }
    function preset(event) {
      const next = { Home:'morning', Evening:'evening', Sleep:'midnight', Movie:'evening' }[event.detail]
      if (event.detail === 'Away') pause()
      if (next) {
        pause()
        setTrack(next)
        setError('')
      }
    }
    window.addEventListener('haven:alarm', pause)
    window.addEventListener('haven:scene', preset)
    return () => {
      window.removeEventListener('haven:alarm', pause)
      window.removeEventListener('haven:scene', preset)
    }
  }, [])

  function changeTrack(next) {
    player.current.pause()
    setPlaying(false)
    setTrack(next)
    setError('')
  }

  function importTrack(event) {
    const file = event.target.files[0]
    if (!file) return
    setLocal({ name:file.name, url:URL.createObjectURL(file) })
    changeTrack('local')
    event.target.value = ''
  }

  async function toggle() {
    const node = player.current
    if (!node.paused) {
      node.pause()
      setPlaying(false)
      return
    }
    setError('')
    try { await node.play() }
    catch (err) { if (err.name !== 'AbortError') setError('playback') }
  }

  return <section className="dash-panel local-music" hidden={!visible}>
    <header>
      <h2><Headphones size={20}/>{say('Local music','本地音乐')}</h2>
      <small>{say('Plays on this browser','在当前浏览器播放')}</small>
    </header>
    <audio ref={player} src={source} preload={visible?'metadata':'none'}
      onEmptied={()=>{setPlaying(false);setDuration(0);setPosition(0)}}
      onLoadedMetadata={e=>setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
      onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)}
      onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}
      onError={()=>setError('playback')}/>
    <div className="music-controls">
      <div className="music-select">
        <label>{say('Speaker zone','扬声器区域')}
          <select value={zone} onChange={e=>setZone(e.target.value)}>
            {speakerRooms.map(id=><option key={id} value={id}>{say(...zoneNames[id])}</option>)}
          </select>
        </label>
        <label>{say('Track','曲目')}
          <select value={track} onChange={e=>changeTrack(e.target.value)}>
            {tracks.map(([id,en,zh])=><option key={id} value={id}>{say(en,zh)}</option>)}
            {local && <option value="local">{local.name}</option>}
          </select>
        </label>
      </div>
      <div className="music-transport">
        <button className="dash-primary" type="button" onClick={toggle}>
          {playing?<Pause size={17}/>:<Play size={17}/>} {playing?say('Pause','暂停'):say('Play','播放')}
        </button>
        <label>{say('Position','播放进度')}
          <input aria-valuetext={time(position)} type="range" min="0" max={duration} step=".1"
            value={Math.min(position,duration)} disabled={!duration} onChange={e=>{
              player.current.currentTime=+e.target.value
              setPosition(+e.target.value)
            }}/>
        </label>
        <output>{time(position)} / {time(duration)}</output>
      </div>
      <div className="music-volume">
        <button type="button" aria-label={say('Mute','静音')} aria-pressed={muted} onClick={()=>setMuted(!muted)}>
          {muted?<VolumeX size={20}/>:<Volume2 size={20}/>}
        </button>
        <label>{say('Volume','音量')} <input type="range" min="0" max="100" value={volume} onChange={e=>setVolume(+e.target.value)}/></label>
        <label className="music-file"><Upload size={16}/>{say('Open audio file','打开音频文件')}
          <input type="file" accept="audio/*" onChange={importTrack}/>
        </label>
      </div>
      {error && <p role="alert">{say('Could not play this track. Choose another or try Play again.','无法播放此曲目。请选择其他曲目或再次点击播放。')}</p>}
      <p className="music-note"><Music2 size={14}/>{say('Speaker zones are simulated. Imported files stay in this tab.','扬声器区域为模拟。导入的文件仅保存在此标签页。')}</p>
    </div>
  </section>
}
