import { localizedName } from '../language.mjs'
import { rooms } from './model.mjs'

const labels = {
  power: ['电源', 'Power'], mode: ['模式', 'Mode'], brightness: ['亮度', 'Brightness'],
  targetTemperature: ['目标温度', 'Set point'], speed: ['风速', 'Speed'], opening: ['开度', 'Opening'],
  occupied: ['人体感应', 'Presence'], cool: ['制冷', 'Cool'], dry: ['除湿', 'Dry'], fan: ['送风', 'Fan'],
  temperature: ['温度', 'Temperature'], humidity: ['湿度', 'Humidity'],
  spring: ['春季', 'Spring'], summer: ['夏季', 'Summer'], autumn: ['秋季', 'Autumn'], winter: ['冬季', 'Winter'],
  command: ['设备指令', 'Command'], scene: ['场景', 'Scene'], climate: ['温湿度', 'Climate'],
  pending: ['执行中', 'Running'], succeeded: ['已完成', 'Completed'], waiting: ['等待中', 'Waiting'],
  skipped: ['已跳过', 'Skipped'], failed: ['失败', 'Failed'], partial: ['部分完成', 'Partially applied'],
  timed_out: ['超时', 'Timed out'], rejected: ['已拒绝', 'Rejected'], updated: ['已更新', 'Updated'],
  offline: ['离线', 'Offline'], automatic: ['自动', 'Automatic'], override: ['手动接管', 'Override'],
}
export const livingSpaces = rooms.filter(({ id }) => id !== 'hall')
export const unit = (key) => ({ temperature: ' °C', targetTemperature: ' °C', humidity: '%', opening: '%', brightness: '%' })[key] || ''
export const rounded = (n) => Math.round(n * 10) / 10

export function copy(language, devices) {
  const en = language === 'en'
  const t = (zh, english) => en ? english : zh
  const label = (key) => labels[key] ? t(...labels[key]) : key
  const name = (item) => localizedName(item, language)
  const roomName = (key) => key ? name(rooms.find((r) => r.id === key) ?? { name: key }) : t('全屋', 'Whole home')
  const deviceName = (key) => devices.find((d) => d.id === key)?.name || key
  function value(key, raw) {
    if (key === 'occupied') return raw ? t('有人', 'Occupied') : t('无人', 'Vacant')
    if (typeof raw === 'boolean') return raw ? t('开启', 'On') : t('关闭', 'Off')
    if (typeof raw === 'number') return rounded(raw) + unit(key)
    return label(raw)
  }
  const time = (date, full = false) => new Date(date).toLocaleString(en ? 'en-GB' : 'zh-CN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    ...(full && { month: 'short', day: 'numeric' }),
  })
  return { t, en, label, name, value, time, deviceName, roomName }
}
