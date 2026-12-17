const THAI_CHAR_RE = /[\u0e00-\u0e7f]/;
const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

/**
 * Exact domain glossary for construction, sand-pit operations, fleet, fuel,
 * payroll positions, expense categories, spare parts, and site utilities.
 */
const EXACT_GLOSSARY_ZH: Record<string, string> = {
  // Payroll positions & roles
  บริหาร: '管理层',
  ผู้บริหาร: '管理层',
  กรรมการ: '董事',
  ผู้จัดการ: '经理',
  ผู้จัดการทั่วไป: '总经理',
  ผู้จัดการสนาม: '现场经理',
  ผู้จัดการหน้างาน: '现场经理',
  หัวหน้าหน้างาน: '现场主管',
  หัวหน้างาน: '现场主管',
  โฟร์แมน: '现场领班',
  บัญชี: '会计',
  พนักงานบัญชี: '会计',
  การเงิน: '财务',
  ธุรการ: '行政文员',
  เสมียน: '文员',
  จัดซื้อ: '采购员',
  พนักงานประจำ: '正式员工',
  พนักงานรายเดือน: '月薪员工',
  พนักงานรายวัน: '日薪工人',
  คนงานรายวัน: '日薪工人',
  คนงานทั่วไป: '普通工人',
  คนงาน: '工人',
  คนนอนเฝ้าท่า: '夜间值守',
  คนเฝ้าท่า: '码头值守',
  ยาม: '保安值守',
  'รปภ.': '保安',
  คนขับรถ: '司机',
  คนขับรถแมคโคร: '挖掘机司机',
  คนขับรถแม็คโคร: '挖掘机司机',
  คนขับรถขุด: '挖掘机司机',
  คนขับแบคโฮ: '挖掘机司机',
  คนขับรถดั๊ม: '自卸车司机',
  คนขับรถบรรทุก: '卡车司机',
  คนขับรถหกล้อ: '六轮车司机',
  คนขับหกล้อ: '六轮车司机',
  ช่าง: '技工',
  ช่างซ่อม: '机修工',
  ช่างเครื่อง: '机修工',
  ช่างเชื่อม: '焊工',
  ช่างไฟ: '电工',
  แม่บ้าน: '保洁员',
  รายการคนงานเพิ่มเติม: '其他人工项目',

  // Fleet & machinery types
  รถแมคโคร: '挖掘机',
  รถแม็คโคร: '挖掘机',
  รถขุด: '挖掘机',
  รถแบคโฮ: '挖掘机',
  แบคโฮ: '挖掘机',
  รถดั๊ม: '自卸车',
  รถดัมพ์: '自卸车',
  รถบรรทุกดั๊ม: '自卸卡车',
  รถหกล้อ: '六轮自卸车',
  หกล้อ: '六轮自卸车',
  รถหกล้อดั๊ม: '六轮自卸车',
  รถสิบล้อ: '十轮自卸车',
  สิบล้อ: '十轮自卸车',
  รถสิบล้อดั๊ม: '十轮自卸车',
  รถบรรทุก: '卡车',
  รถกระบะ: '皮卡车',
  รถตัก: '装载机',
  รถตักล้อยาง: '轮式装载机',
  รถไถ: '推土机',
  รถแทรกเตอร์: '拖拉机',
  รถบด: '压路机',
  รถเครน: '起重机',
  รถโม่ปูน: '混凝土搅拌车',
  รถน้ำ: '洒水车',
  เรือดูดทราย: '抽沙船',
  โป๊ะดูดทราย: '抽沙船',
  เครื่องสูบน้ำ: '抽水机',
  ปั๊มน้ำ: '水泵',
  เครื่องปั่นไฟ: '发电机',

  // Fuel types & lubricants
  'ดีเซล B7': 'B7柴油',
  'น้ำมันดีเซล B7': 'B7柴油',
  'ดีเซล B10': 'B10柴油',
  'น้ำมันดีเซล B10': 'B10柴油',
  'ดีเซล B20': 'B20柴油',
  ดีเซลหมุนเร็ว: '高速柴油',
  ดีเซล: '柴油',
  น้ำมันดีเซล: '柴油',
  โซล่า: '柴油',
  น้ำมันโซล่า: '柴油',
  เบนซิน: '汽油',
  น้ำมันเบนซิน: '汽油',
  'แก๊สโซฮอล์ 95': '95号汽油',
  'แก๊สโซฮอล์ 91': '91号汽油',
  'แก๊สโซฮอล์ E20': 'E20汽油',
  น้ำมันเครื่อง: '机油',
  น้ำมันไฮดรอลิค: '液压油',
  น้ำมันไฮดรอลิก: '液压油',
  น้ำมันเกียร์: '齿轮油',
  น้ำมันเบรก: '刹车油',
  จาระบี: '润滑脂(黄油)',
  น้ำยาหล่อเย็น: '冷却液',

  // Fuel stations & delivery sources
  ซื้อจากปั๊มน้ำมัน: '加油站购油',
  รถน้ำมันมาส่ง: '油罐车送油',
  'ปตท.': 'PTT加油站',
  ปตท: 'PTT加油站',
  PTT: 'PTT加油站',
  บางจาก: 'Bangchak加油站',
  เชลล์: 'Shell加油站',
  พีที: 'PT加油站',
  PT: 'PT加油站',
  คาลเท็กซ์: 'Caltex加油站',
  ซัสโก้: 'Susco加油站',
  เอสโซ่: 'Esso加油站',
  ถังหน้างาน: '工地油罐',
  แทงค์หน้างาน: '工地油罐',

  // Categories
  เงินเดือน: '员工薪资',
  ค่าแรง: '人工费',
  ค่าแรงคนงาน: '工人劳务费',
  ค่าแรงและเงินเดือน: '人工及员工薪资',
  ต้นทุนรถขุด: '挖掘机成本',
  ค่ารถแมคโคร: '挖掘机费用',
  ค่ารถแม็คโคร: '挖掘机费用',
  ค่าเช่ารถ: '车辆机械租赁费',
  ค่าเช่าเครื่องจักร: '机械租赁费',
  ค่าน้ำมัน: '燃油费',
  ค่าน้ำมันเชื้อเพลิง: '燃油费',
  น้ำมันเชื้อเพลิง: '燃油费',
  ค่าอะไหล่: '配件费',
  อะไหล่: '配件',
  ค่าอะไหล่และซ่อมบำรุง: '配件及维修保养费',
  อะไหล่และซ่อมบำรุง: '配件及维修保养费',
  ค่าซ่อมบำรุง: '维修保养费',
  ซ่อมบำรุง: '维修保养费',
  ค่าซ่อมรถ: '车辆机械维修费',
  ค่าซ่อมเครื่องจักร: '机械维修费',
  ค่าสาธารณูปโภค: '水电及公用事业费',
  สาธารณูปโภค: '水电及公用事业费',
  ค่าวัสดุสิ้นเปลือง: '耗材费',
  วัสดุสิ้นเปลือง: '耗材',
  ค่าวัสดุก่อสร้าง: '建筑材料费',
  วัสดุก่อสร้าง: '建筑材料',
  ค่าอุปกรณ์: '设备及工具费',
  ค่าอุปกรณ์หน้างาน: '现场设备及工具费',
  อุปกรณ์หน้างาน: '现场设备及工具',
  ค่าเครื่องมือช่าง: '五金工具费',
  เครื่องมือช่าง: '五金工具',
  ค่าสำนักงาน: '办公费用',
  ค่าใช้จ่ายสำนักงาน: '办公费用',
  อุปกรณ์สำนักงาน: '办公用品',
  ค่าอาหารและน้ำดื่ม: '餐饮及饮水费',
  ค่าอาหาร: '餐饮费',
  อาหารและเครื่องดื่ม: '餐饮费',
  สวัสดิการ: '员工福利费',
  ค่าสวัสดิการ: '员工福利费',
  ค่าเดินทาง: '差旅交通费',
  ค่าขนส่ง: '运输费',
  'ค่าขนส่ง (ไทวัสดุเชียงใหม่)': '运输费 (清迈泰瓦萨杜建材)',
  ไทวัสดุเชียงใหม่: '清迈泰瓦萨杜建材',
  ค่าขนย้าย: '设备搬运费',
  ค่าเช่าที่ดิน: '土地租金',
  ค่าเช่าบ้านพัก: '宿舍租金',
  ค่าเช่าแคมป์: '营地租金',
  ค่าเช่า: '租金费用',
  ค่าธรรมเนียม: '手续费',
  ค่าภาษีและค่าธรรมเนียม: '税费及手续费',
  ค่าใช้จ่ายทั่วไป: '日常行政开支',
  ค่าใช้จ่ายเบ็ดเตล็ด: '杂项开支',
  เบ็ดเตล็ด: '杂项开支',
  ค่าใช้จ่ายอื่นๆ: '其他费用',
  อื่นๆ: '其他',
  ไม่ระบุหมวดหมู่: '未分类费用',

  // Common general expense items, parts & utilities
  สายไฮดรอลิค: '液压油管',
  สายไฮดรอลิก: '液压油管',
  อัดสายไฮดรอลิค: '压制液压油管',
  อัดสายไฮดรอลิก: '压制液压油管',
  น้ำปะปา: '自来水费',
  น้ำประปา: '自来水费',
  ค่าน้ำปะปา: '自来水费',
  ค่าน้ำประปา: '自来水费',
  ค่าน้ำ: '水费',
  ค่าไฟ: '电费',
  ค่าไฟฟ้า: '电费',
  ไฟฟ้า: '电费',
  ค่าทิ้งขยะ: '垃圾处理费',
  ทิ้งขยะ: '垃圾处理费',
  ค่าขยะ: '垃圾处理费',
  ค่าอินเทอร์เน็ต: '网络费',
  ค่าเน็ต: '网络费',
  อินเทอร์เน็ต: '网络费',
  ค่าโทรศัพท์: '电话费',
  น้ำดื่ม: '饮用水',
  ค่าน้ำดื่ม: '饮用水费',
  น้ำแข็ง: '冰块',
  ค่าน้ำแข็ง: '冰块费',
  ฟันบุ้งกี๋: '挖斗齿',
  เล็บมือเสือ: '挖斗齿',
  บุ้งกี๋: '挖斗',
  สลัก: '销轴',
  บูช: '衬套',
  สลักบูช: '销轴及衬套',
  ซีล: '油封/密封圈',
  โอริง: 'O型密封圈',
  ชุดซีล: '密封修理包',
  ไส้กรอง: '滤芯',
  กรองน้ำมันเครื่อง: '机油滤芯',
  กรองโซล่า: '柴油滤芯',
  กรองดีเซล: '柴油滤芯',
  กรองอากาศ: '空气滤芯',
  กรองไฮดรอลิค: '液压滤芯',
  แบตเตอรี่: '蓄电池',
  ไดชาร์จ: '发电机(充电机)',
  ไดสตาร์ท: '起动机(马达)',
  ยางรถ: '轮胎',
  ยางใน: '内胎',
  ปะยาง: '补胎费',
  ค่าปะยาง: '补胎费',
  เปลี่ยนยาง: '更换轮胎',
  สายพาน: '皮带',
  ลูกปืน: '轴承',
  ตลับลูกปืน: '轴承',
  ลวดเชื่อม: '焊条',
  ใบตัด: '切割片',
  ใบเจียร: '打磨片',
  น็อต: '螺丝螺母',
  น็อตสแตนเลส: '不锈钢螺丝',
  สกรู: '螺丝',
  ท่อพีวีซี: 'PVC管',
  'ท่อ PVC': 'PVC管',
  ข้อต่อท่อ: '管件接头',
  วาล์วน้ำ: '水阀',
  สายไฟ: '电线电缆',
  หลอดไฟ: '灯泡/灯具',
  สปอตไลท์: '投光灯',
  เชือก: '绳索',
  ผ้าใบ: '篷布',
  ปูน: '水泥',
  ปูนซีเมนต์: '水泥',
  ทราย: '沙子',
  หิน: '碎石',
  หินคลุก: '级配碎石',
  เหล็ก: '钢材',
  ไม้แบบ: '模板木料',
  ค่าแรงช่าง: '维修人工费',
  ค่าช่าง: '维修人工费',
  ค่ารถเทรลเลอร์: '拖车运输费',
  ค่าโลว์เบด: '平板拖车费',
};

const STATION_MAP_ZH: Array<[RegExp, string]> = [
  [/(?:ปั๊ม)?ปตท\.?|PTT/i, 'PTT加油站'],
  [/(?:ปั๊ม)?บางจาก|Bangchak/i, 'Bangchak加油站'],
  [/(?:ปั๊ม)?เชลล์|Shell/i, 'Shell加油站'],
  [/(?:ปั๊ม)?พีที|\bPT\b/i, 'PT加油站'],
  [/(?:ปั๊ม)?คาลเท็กซ์|Caltex/i, 'Caltex加油站'],
  [/(?:ปั๊ม)?ซัสโก้|Susco/i, 'Susco加油站'],
  [/(?:ปั๊ม)?เอสโซ่|Esso/i, 'Esso加油站'],
  [/ถังหน้างาน|แทงค์หน้างาน/, '工地油罐'],
];

const FUEL_KIND_MAP_ZH: Array<[RegExp, string]> = [
  [/(?:น้ำมัน)?ดีเซล\s*B7/i, 'B7柴油'],
  [/(?:น้ำมัน)?ดีเซล\s*B10/i, 'B10柴油'],
  [/(?:น้ำมัน)?ดีเซล\s*B20/i, 'B20柴油'],
  [/ดีเซลหมุนเร็ว/, '高速柴油'],
  [/(?:น้ำมัน)?(?:ดีเซล|โซล่า)/, '柴油'],
  [/แก๊สโซฮอล์\s*95/, '95号汽油'],
  [/แก๊สโซฮอล์\s*91/, '91号汽油'],
  [/แก๊สโซฮอล์\s*E20/i, 'E20汽油'],
  [/(?:น้ำมัน)?เบนซิน/, '汽油'],
  [/น้ำมันไฮดรอลิ[คก]/, '液压油'],
  [/น้ำมันเครื่อง/, '机油'],
  [/น้ำมันเกียร์/, '齿轮油'],
  [/จาระบี/, '润滑脂(黄油)'],
];

const SORTED_PHRASE_ENTRIES: Array<[string, string]> = Object.entries(EXACT_GLOSSARY_ZH).sort(
  (a, b) => b[0].length - a[0].length,
);

function normalizeInput(raw: string): string {
  return (raw || '').trim().replace(/\s+/g, ' ');
}

/**
 * Formats a YYYY-MM month key in Simplified Chinese, e.g. "2026-12" -> "2026年12月".
 */
export function formatChineseMonthLabel(monthKey: string): string {
  const [yStr, mStr] = (monthKey || '').split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return monthKey;
  return `${y}年${m}月`;
}

/**
 * Translates role suffixes on worker names (such as "(คนนอนเฝ้าท่า)") without
 * machine-translating Thai personal nicknames into literal nouns.
 */
export function translatePersonWithRoleToZh(name: string): string {
  const clean = normalizeInput(name);
  if (!clean) return '';
  if (/\(คนนอนเฝ้าท่า\)/.test(clean)) return '夜间值守';
  if (/\(คนเฝ้าท่า\)/.test(clean)) return '码头值守';
  if (/\(รายวัน\)/.test(clean)) return '日薪工人';
  return '';
}

function tryFuelDescriptionRule(clean: string): string | null {
  let matchedFuel = '';
  let rest = clean;
  for (const [re, zh] of FUEL_KIND_MAP_ZH) {
    if (re.test(rest)) {
      matchedFuel = zh;
      rest = rest.replace(re, ' ');
      break;
    }
  }
  if (!matchedFuel) return null;

  let actionPrefix = '';
  if (/^(?:ซื้อ|จัดซื้อ)/.test(clean)) {
    actionPrefix = '购买';
    rest = rest.replace(/^(?:ซื้อ|จัดซื้อ)/, ' ');
  } else if (/^เติม/.test(clean)) {
    actionPrefix = '加注';
    rest = rest.replace(/^เติม/, ' ');
  } else if (/^ค่า/.test(clean)) {
    rest = rest.replace(/^ค่า/, ' ');
  }

  let matchedStation = '';
  for (const [re, zh] of STATION_MAP_ZH) {
    if (re.test(rest)) {
      matchedStation = zh;
      rest = rest.replace(re, ' ');
      break;
    }
  }

  // Only treat as complete fuel pattern if no extra unknown Thai words remain
  const leftover = rest.replace(/[\s·\-().,/#0-9a-zA-Z]+/g, '');
  if (THAI_CHAR_RE.test(leftover)) return null;

  const base = `${actionPrefix}${matchedFuel}`;
  return matchedStation ? `${base} (${matchedStation})` : base;
}

function tryStructuralRule(clean: string): string | null {
  // Numbered excavators / machines
  const excMatch = clean.match(/^(?:รถแม็?คโคร|รถขุด|แบคโฮ)\s*คันที่\s*(\d+)$/);
  if (excMatch) return `${excMatch[1]}号挖掘机`;

  // Numbered dump trucks / trucks
  const dumpMatch = clean.match(/^รถ(?:ดั๊?ม|ดัมพ์)\s*คันที่\s*(\d+)$/);
  if (dumpMatch) return `${dumpMatch[1]}号自卸车`;

  const sixWheelMatch = clean.match(/^(?:รถ)?หกล้อ\s*คันที่\s*(\d+)$/);
  if (sixWheelMatch) return `${sixWheelMatch[1]}号六轮自卸车`;

  const tenWheelMatch = clean.match(/^(?:รถ)?สิบล้อ\s*คันที่\s*(\d+)$/);
  if (tenWheelMatch) return `${tenWheelMatch[1]}号十轮自卸车`;

  const truckMatch = clean.match(/^รถบรรทุก\s*คันที่\s*(\d+)$/);
  if (truckMatch) return `${truckMatch[1]}号卡车`;

  // Payroll periods
  const half1Match = clean.match(/^งวด\s*1\s*\(วันที่\s*1[–-]15\)$/);
  if (half1Match) return '第1期 (1–15日)';

  const half2Match = clean.match(/^งวด\s*2\s*\(วันที่\s*16[–-](\d+)\)$/);
  if (half2Match) return `第2期 (16–${half2Match[1]}日)`;

  const monthlyMatch = clean.match(/^รายเดือน\s*\(1[–-](\d+)\)$/);
  if (monthlyMatch) return `月结 (1–${monthlyMatch[1]}日)`;

  // Machine model codes (e.g. SK200-10 (...), SDLG (E6210H))
  if (/^(?:SK\d+|PC\d+|CAT\s*\d+|SDLG)/i.test(clean)) {
    const codeOnly = clean.match(/^[A-Za-z0-9-]+/)?.[0] ?? clean;
    return `挖掘机 (${codeOnly})`;
  }

  return tryFuelDescriptionRule(clean);
}

function tryCompositionalGlossary(clean: string): { zh: string; complete: boolean } {
  let working = clean;
  let prefixZh = '';
  let suffixZh = '';

  if (working.startsWith('ค่าซ่อม')) {
    prefixZh = '维修';
    suffixZh = '费';
    working = working.slice('ค่าซ่อม'.length).trim();
  } else if (working.startsWith('ซ่อม')) {
    prefixZh = '维修';
    working = working.slice('ซ่อม'.length).trim();
  } else if (working.startsWith('เปลี่ยน')) {
    prefixZh = '更换';
    working = working.slice('เปลี่ยน'.length).trim();
  } else if (working.startsWith('ซื้อ')) {
    prefixZh = '购买';
    working = working.slice('ซื้อ'.length).trim();
  } else if (working.startsWith('ค่า')) {
    suffixZh = '费';
    working = working.slice('ค่า'.length).trim();
  }

  if (EXACT_GLOSSARY_ZH[working]) {
    const core = EXACT_GLOSSARY_ZH[working];
    const combined = `${prefixZh}${core}${suffixZh && !core.endsWith('费') ? suffixZh : ''}`;
    return { zh: combined, complete: true };
  }

  let replaced = working;
  let matchedCount = 0;
  for (const [th, zh] of SORTED_PHRASE_ENTRIES) {
    if (th.length >= 3 && replaced.includes(th)) {
      replaced = replaced.split(th).join(` ${zh} `);
      matchedCount += 1;
    }
  }

  if (matchedCount === 0) {
    return { zh: '', complete: false };
  }

  const normalizedReplaced = replaced.replace(/\s+/g, ' ').trim();
  const hasRemainingThai = THAI_CHAR_RE.test(normalizedReplaced);
  if (!hasRemainingThai) {
    const core = normalizedReplaced.replace(/\s+/g, '');
    const combined = `${prefixZh}${core}${suffixZh && !core.endsWith('费') ? suffixZh : ''}`;
    return { zh: combined, complete: true };
  }

  return { zh: '', complete: false };
}

/**
 * Tier 1 synchronous Thai -> Simplified Chinese translation.
 * Returns empty string if input has no Thai text or requires remote translation.
 */
export function translateThaiToChineseSync(raw: string): string {
  const clean = normalizeInput(raw);
  if (!clean || clean === '—' || clean === '-') return '';
  if (!THAI_CHAR_RE.test(clean)) return '';

  const exact = EXACT_GLOSSARY_ZH[clean];
  if (exact) return exact;

  const structural = tryStructuralRule(clean);
  if (structural) return structural;

  const composed = tryCompositionalGlossary(clean);
  if (composed.complete && composed.zh) return composed.zh;

  return '';
}

/**
 * Returns true when `raw` contains Thai characters that Tier 1 could not
 * completely translate offline, signaling Tier 2 (`/api/translate-zh`) to translate it.
 */
export function needsRemoteTranslation(raw: string): boolean {
  const clean = normalizeInput(raw);
  if (!clean || clean === '—' || clean === '-') return false;
  if (!THAI_CHAR_RE.test(clean)) return false;
  if (CJK_CHAR_RE.test(clean) && !THAI_CHAR_RE.test(clean)) return false;
  return translateThaiToChineseSync(clean) === '';
}

/**
 * Resolves the Simplified Chinese translation for `raw`, preferring any cached
 * Tier 2 remote translation and falling back to Tier 1 instant glossary/pattern translation.
 */
export function resolvePartnerBZh(
  raw: string,
  remoteCache?: Record<string, string>,
): string {
  const clean = normalizeInput(raw);
  if (!clean || clean === '—' || clean === '-') return '';
  const cached = remoteCache?.[clean] ?? remoteCache?.[raw];
  if (cached && cached.trim()) return cached.trim();
  return translateThaiToChineseSync(clean);
}
