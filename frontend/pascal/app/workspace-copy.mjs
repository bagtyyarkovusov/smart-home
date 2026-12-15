import { savedLanguage } from './language.mjs'

const english = {
  '编辑户型': 'Edit floor plan', '返回控制台': 'Back to dashboard',
  '户型工具': 'Layout tools', '命令处理中': 'Command pending', '命令已确认': 'Command confirmed', '命令超时': 'Command timed out',
  '命令被拒绝': 'Command rejected', '就绪': 'Ready', '有未保存的更改': 'Unsaved changes', '正在保存…': 'Saving…',
  '已保存': 'Saved', '保存已暂停': 'Save paused', '保存失败，草稿仍可编辑。': 'Save failed. The draft is still editable.',
  '正在加载户型编辑器…': 'Loading layout editor…', '智慧家居电源控制': 'Smart Home power', '已确认电源状态': 'Confirmed power',
  '开启': 'On', '关闭': 'Off', '无法确认命令结果。': 'Could not confirm the command.', '查询命令状态': 'Check command status',
  '待确认': 'Unknown', '确认于': 'Confirmed at', '等待确认状态': 'Awaiting confirmed state', '户型工具面板': 'Layout tool panels',
  '绘制': 'Draw', '家具目录': 'Furniture catalog', '绘制墙体': 'Draw wall', '绘制房间': 'Draw room', '搜索家具': 'Search furniture',
  '类别': 'Category', '全部类别': 'All categories', '没有符合条件的家具': 'No matching furniture', '已在户型中': 'Already in layout',
  '清除筛选': 'Clear filters', '选择家具后点击户型图，也可以将家具拖到图中。': 'Select furniture, then click the plan or drag the furniture onto it.',
  '打开 2D 户型图': 'Open 2D plan', '坐标放置': 'Place at coordinates', '选择家具后可按坐标放置。': 'Choose an item to place by coordinates.',
  'X（厘米）': 'X (cm)', 'Z（厘米）': 'Z (cm)', '按坐标放置': 'Place at coordinates',
  '2D 落地灯状态': '2D floor lamp state', '在 2D 图中选择落地灯': 'Select floor lamp in 2D', '在 3D 图中选择落地灯': 'Select floor lamp in 3D',
  '导入失败，请选择有效的户型 JSON 文件。': 'Import failed. Choose a valid layout JSON file.', '已取消放置。': 'Placement canceled.',
  '智慧家居': 'Haven Smart Home', '住宅控制台': 'Home dashboard', '导入户型': 'Import layout', '3D 墙体显示': '3D walls',
  '完整墙体': 'Full walls', '剖切': 'Cutaway', '半透明': 'Translucent', '低墙': 'Low walls', '重试保存': 'Retry save',
  '保存户型': 'Save layout', '可保存': 'Ready to save', '实时状态': 'Live updates', '连接中': 'Connecting', '已连接': 'Connected',
  '已断开': 'Disconnected', '已暂停': 'Paused', '重新连接': 'Reconnect', '暂停实时更新': 'Pause live updates', '设备列表': 'Device list',
  '设备': 'Devices', '落地灯': 'Floor lamp', '没有已绑定的设备': 'No linked devices',
}

export const workspaceText = (text) => savedLanguage() === 'en' ? english[text] ?? text : text
export const workspacePhrase = (zh, en) => savedLanguage() === 'en' ? en : zh
