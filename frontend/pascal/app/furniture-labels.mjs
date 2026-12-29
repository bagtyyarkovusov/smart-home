const names = {
  'wall-curtain':'智能窗帘', 'wall-ac': '壁挂空调',
  'floor-lamp': '落地灯', 'lounge-chair': '休闲椅', 'coffee-table': '茶几',
  'potted-plant': '盆栽', rug: '地毯', stool: '矮凳', bench: '长凳', 'ceramic-vase': '陶瓷花瓶',
}
const categories = {
  Curtains:'窗帘', Climate: '温控', furniture: '家具',
  Lighting: '照明', Seating: '座椅', Tables: '桌几', Decor: '装饰', Plants: '绿植', Rugs: '地毯',
}

const demoEnglish = {
  'demo-laundry':'Washer and dryer', 'demo-wardrobe':'Wardrobe',
  'demo-foliage': 'Potted vine', 'demo-bed': 'Double bed', 'demo-kitchen': 'Kitchen counter', 'demo-media-console': 'TV console',
  'demo-sofa': 'Three-seat sofa', 'demo-desk': 'Desk', 'demo-bookcase': 'Bookcase',
  'demo-dining-table': 'Dining table', 'demo-chair': 'Chair', 'demo-sideboard': 'Sideboard',
  'demo-print': 'Framed art', 'demo-poster': 'Poster', 'demo-basin': 'Vanity',
  'demo-toilet': 'Toilet', 'demo-shower': 'Shower', 'demo-single-bed': 'Single bed',
}

export const furnitureName = (asset, language = 'zh') => language === 'en'
  ? demoEnglish[asset.id] ?? asset.name
  : names[asset.id] ?? asset.name
export const furnitureCategory = (category, language = 'zh') => language === 'en' ? (category === 'furniture' ? 'Furniture' : category) : categories[category] ?? category
