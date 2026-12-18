export const APPROVED_BOQ_UNITS = [
  'LS',
  'Item',
  'm3',
  'm2',
  'LM',
  'R.M.',
  'No.',
] as const;

export type ApprovedBoqUnit = (typeof APPROVED_BOQ_UNITS)[number];

export type FinishingSubSectionId = '7.1' | '7.2' | '7.3';

export interface FinishingSubSectionMeta {
  id: FinishingSubSectionId;
  nameEn: string;
  nameAr: string;
}

export const FINISHING_SUBSECTIONS: FinishingSubSectionMeta[] = [
  { id: '7.1', nameEn: '7.1 Walls Works', nameAr: '7.1 أعمال الجدران والدهان واللياسة' },
  { id: '7.2', nameEn: '7.2 Flooring Works', nameAr: '7.2 أعمال الأرضيات والرخام والسيراميك' },
  {
    id: '7.3',
    nameEn: '7.3 False Ceiling & Gypsum Works',
    nameAr: '7.3 أعمال الأسقف المستعارة والجبس',
  },
];

export interface StandardCategoryMeta {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  defaultDiscipline:
    | 'general'
    | 'architectural'
    | 'structural'
    | 'plumbing'
    | 'electrical'
    | 'hvac'
    | 'civil_defense'
    | 'external';
}

export const STANDARD_BOQ_CATEGORIES: StandardCategoryMeta[] = [
  {
    id: '01',
    code: '01',
    nameEn: 'Preliminary Works',
    nameAr: 'الأعمال التمهيدية',
    defaultDiscipline: 'general',
  },
  {
    id: '02',
    code: '02',
    nameEn: 'Earth Works',
    nameAr: 'أعمال الحفر والردم',
    defaultDiscipline: 'structural',
  },
  {
    id: '03',
    code: '03',
    nameEn: 'Shoring & Dewatering Works',
    nameAr: 'أعمال التدعيم ونزح المياه',
    defaultDiscipline: 'structural',
  },
  {
    id: '04',
    code: '04',
    nameEn: 'RCC Substructure Works',
    nameAr: 'أعمال الخرسانة أسفل منسوب الدور الأرضي',
    defaultDiscipline: 'structural',
  },
  {
    id: '05',
    code: '05',
    nameEn: 'RCC Superstructure Works',
    nameAr: 'أعمال الخرسانة للدور الأرضي وما فوق',
    defaultDiscipline: 'structural',
  },
  {
    id: '06',
    code: '06',
    nameEn: 'Block Works',
    nameAr: 'أعمال الطابوق',
    defaultDiscipline: 'architectural',
  },
  {
    id: '07',
    code: '07',
    nameEn:
      'Finishing Works (7.1 Walls Works, 7.2 Flooring Works, 7.3 False Ceiling & Gypsum Works)',
    nameAr: 'أعمال التشطيبات',
    defaultDiscipline: 'architectural',
  },
  {
    id: '08',
    code: '08',
    nameEn: 'Waterproofing Works',
    nameAr: 'أعمال العزل المائي والحراري',
    defaultDiscipline: 'architectural',
  },
  {
    id: '09',
    code: '09',
    nameEn: 'Aluminum Works',
    nameAr: 'أعمال الألمنيوم',
    defaultDiscipline: 'architectural',
  },
  {
    id: '10',
    code: '10',
    nameEn: 'Doors & Wood/Joinery Works',
    nameAr: 'أعمال الأبواب والخزائن',
    defaultDiscipline: 'architectural',
  },
  {
    id: '11',
    code: '11',
    nameEn: 'Electrical Works',
    nameAr: 'أعمال الكهرباء والتمديدات الكهربائية',
    defaultDiscipline: 'electrical',
  },
  {
    id: '12',
    code: '12',
    nameEn: 'Etisalat / Telecom Works',
    nameAr: 'أعمال الاتصالات',
    defaultDiscipline: 'electrical',
  },
  {
    id: '13',
    code: '13',
    nameEn: 'Plumbing & Sanitary Works',
    nameAr: 'أعمال الصرف والتمديدات الصحية',
    defaultDiscipline: 'plumbing',
  },
  {
    id: '14',
    code: '14',
    nameEn: 'Gas Works',
    nameAr: 'أعمال الغاز',
    defaultDiscipline: 'plumbing',
  },
  {
    id: '15',
    code: '15',
    nameEn: 'Air Conditioning Works',
    nameAr: 'أعمال التكييف',
    defaultDiscipline: 'hvac',
  },
  {
    id: '16',
    code: '16',
    nameEn: 'External Works & Boundary Wall',
    nameAr: 'الأعمال الخارجية والسور',
    defaultDiscipline: 'external',
  },
];

export interface ReferenceCatalogEntry {
  key: string;
  categoryId: string;
  subCategory?: FinishingSubSectionId;
  nameEn: string;
  nameAr: string;
  unit: ApprovedBoqUnit;
  rate: number;
  psRate: number | null;
  byOwner: boolean;
  matchPhrases: string[];
}

export const REFERENCE_BOQ_CATALOG: ReferenceCatalogEntry[] = [
  // Section 01: Preliminary Works
  {
    key: '01_mobilization_site_preparation',
    categoryId: '01',
    nameEn: 'Mobilization & Site Preparation',
    nameAr: 'التجهيز والترتيبات الأولية للموقع',
    unit: 'LS',
    rate: 30000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'mobilization & site preparation',
      'mobilization',
      'site preparation',
      'preliminary works',
      'أعمال تمهيدية',
      'تجهيز الموقع',
    ],
  },

  // Section 02: Earth Works
  {
    key: '02_excavation',
    categoryId: '02',
    nameEn: 'Excavation',
    nameAr: 'أعمال الحفر للأساسات',
    unit: 'm3',
    rate: 11,
    psRate: null,
    byOwner: false,
    matchPhrases: ['excavation', 'حفر الأساسات', 'أعمال الحفر'],
  },
  {
    key: '02_refilling_excavation',
    categoryId: '02',
    nameEn: 'Refilling with Result of Excavation',
    nameAr: 'أعمال الردم من ناتج الحفر',
    unit: 'm3',
    rate: 10,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'refilling with result of excavation',
      'backfilling',
      'refilling',
      'ردم من ناتج الحفر',
      'أعمال الردم',
    ],
  },
  {
    key: '02_road_base_layer',
    categoryId: '02',
    nameEn: 'Road Base Layer',
    nameAr: 'طبقة أساس حصوية (Road Base)',
    unit: 'm3',
    rate: 75,
    psRate: null,
    byOwner: false,
    matchPhrases: ['road base layer', 'road base', 'roadbase', 'طبقة أساس', 'رود بيس'],
  },

  // Section 03: Shoring & Dewatering Works
  {
    key: '03_shoring_works',
    categoryId: '03',
    nameEn: 'Shoring Works',
    nameAr: 'أعمال التدعيم لجوانب الحفر',
    unit: 'LS',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: ['shoring works', 'shoring', 'تدعيم جوانب', 'أعمال التدعيم'],
  },
  {
    key: '03_dewatering_works',
    categoryId: '03',
    nameEn: 'Dewatering Works',
    nameAr: 'أعمال نزح المياه الجوفية',
    unit: 'LS',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: ['dewatering works', 'dewatering', 'نزح المياه', 'سحب المياه'],
  },

  // Section 04: RCC Substructure Works
  {
    key: '04_polythene_sheets_1000',
    categoryId: '04',
    nameEn: 'Polythene Sheets 1000 Gauge',
    nameAr: 'فرش نايلون بولي إيثيلين 1000 غيج',
    unit: 'Item',
    rate: 1500,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'polythene sheets 1000 gauge',
      'polythene sheet',
      '1000 gauge',
      'بولي إيثيلين',
      'نايلون عازل',
    ],
  },
  {
    key: '04_pcc_footing_under_tb',
    categoryId: '04',
    nameEn: 'PCC Footing & Under T.B',
    nameAr: 'خرسانة عادية للنظافة تحت القواعد والشدادات',
    unit: 'm3',
    rate: 900,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'pcc footing & under t.b',
      'pcc footing',
      'under t.b',
      'plain concrete',
      'blinding concrete',
      'خرسانة عادية',
      'خرسانة نظافة',
    ],
  },
  {
    key: '04_rcc_footing',
    categoryId: '04',
    nameEn: 'RCC Footing',
    nameAr: 'خرسانة مسلحة للقواعد والأساسات',
    unit: 'm3',
    rate: 1200,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'rcc footing',
      'reinforced concrete footing',
      'isolated footing',
      'خرسانة مسلحة للقواعد',
      'القواعد المسلحة',
    ],
  },
  {
    key: '04_200mm_solid_block',
    categoryId: '04',
    nameEn: '200mm Solid Block',
    nameAr: 'طابوق مصمت 200 مم أسفل المنسوب',
    unit: 'm2',
    rate: 120,
    psRate: null,
    byOwner: false,
    matchPhrases: ['200mm solid block', 'solid block', 'طابوق مصمت'],
  },
  {
    key: '04_rcc_neck_columns',
    categoryId: '04',
    nameEn: 'RCC Neck Columns',
    nameAr: 'خرسانة مسلحة لرقاب الأعمدة',
    unit: 'm3',
    rate: 1200,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'rcc neck columns',
      'neck column',
      'رقاب الأعمدة',
      'رقبة عمود',
    ],
  },
  {
    key: '04_rcc_tie_beams',
    categoryId: '04',
    nameEn: 'RCC Tie Beams',
    nameAr: 'خرسانة مسلحة للجسور الأرضية (الشدادات)',
    unit: 'm3',
    rate: 1200,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'rcc tie beams',
      'tie beam',
      'ground beam',
      'الشدادات',
      'جسور أرضية',
      'ميدات',
    ],
  },
  {
    key: '04_cold_bitumen_substructure',
    categoryId: '04',
    nameEn: 'Cold Bitumen for Substructure',
    nameAr: 'عزل بيتومين بارد للأساسات والخرسانات المدفونة',
    unit: 'Item',
    rate: 3500,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'cold bitumen for substructure',
      'cold bitumen',
      'بيتومين بارد',
      'عزل بيتومين',
    ],
  },
  {
    key: '04_anti_termite_treatment',
    categoryId: '04',
    nameEn: 'Anti-Termite Treatment',
    nameAr: 'معالجة ومكافحة النمل الأبيض (الرمة)',
    unit: 'Item',
    rate: 4500,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'anti-termite treatment',
      'anti termite',
      'termite',
      'النمل الأبيض',
      'الرمة',
    ],
  },
  {
    key: '04_pcc_flooring_100mm_brc',
    categoryId: '04',
    nameEn: 'PCC Flooring 100mm with BRC Mesh',
    nameAr: 'صبة أرضية خرسانة عادية 100 مم مع شبك BRC',
    unit: 'm3',
    rate: 900,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'pcc flooring 100mm with brc mesh',
      'pcc flooring',
      'brc mesh',
      'slab on grade',
      'صبة أرضية',
      'شبك brc',
    ],
  },

  // Section 05: RCC Superstructure Works
  {
    key: '05_rcc_columns',
    categoryId: '05',
    nameEn: 'RCC Columns',
    nameAr: 'خرسانة مسلحة للأعمدة (الدور الأرضي وما فوق)',
    unit: 'm3',
    rate: 1300,
    psRate: null,
    byOwner: false,
    matchPhrases: ['rcc columns', 'superstructure columns', 'خرسانة مسلحة للأعمدة', 'الأعمدة الخرسانية'],
  },
  {
    key: '05_rcc_beams',
    categoryId: '05',
    nameEn: 'RCC Beams',
    nameAr: 'خرسانة مسلحة للجسور والكمرات',
    unit: 'm3',
    rate: 1200,
    psRate: null,
    byOwner: false,
    matchPhrases: ['rcc beams', 'roof beams', 'first floor beams', 'خرسانة مسلحة للجسور', 'الكمرات'],
  },
  {
    key: '05_rcc_slabs',
    categoryId: '05',
    nameEn: 'RCC Slabs',
    nameAr: 'خرسانة مسلحة للأسقف والبلاطات',
    unit: 'm3',
    rate: 1100,
    psRate: null,
    byOwner: false,
    matchPhrases: ['rcc slabs', 'rcc slab', 'roof slab', 'خرسانة مسلحة للأسقف', 'البلاطات الخرسانية'],
  },
  {
    key: '05_rcc_parapet',
    categoryId: '05',
    nameEn: 'RCC Parapet',
    nameAr: 'خرسانة مسلحة لدروة السطح (البارابيت)',
    unit: 'm3',
    rate: 1200,
    psRate: null,
    byOwner: false,
    matchPhrases: ['rcc parapet', 'parapet', 'دروة السطح', 'البارابيت'],
  },

  // Section 06: Block Works
  {
    key: '06_200mm_thermal_block',
    categoryId: '06',
    nameEn: '200mm Thermal Insulation Block',
    nameAr: 'طابوق عازل للحرارة سماكة 200 مم',
    unit: 'm2',
    rate: 115,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      '200mm thermal insulation block',
      'thermal insulation block',
      'insulated block',
      'طابوق عازل',
    ],
  },
  {
    key: '06_200mm_hollow_block',
    categoryId: '06',
    nameEn: '200mm Hollow Block',
    nameAr: 'طابوق مفرغ سماكة 200 مم',
    unit: 'm2',
    rate: 105,
    psRate: null,
    byOwner: false,
    matchPhrases: ['200mm hollow block', '200 mm hollow block', 'طابوق مفرغ 200', 'بلوك 200'],
  },
  {
    key: '06_100mm_hollow_block',
    categoryId: '06',
    nameEn: '100mm Hollow Block',
    nameAr: 'طابوق مفرغ سماكة 100 مم',
    unit: 'm2',
    rate: 95,
    psRate: null,
    byOwner: false,
    matchPhrases: ['100mm hollow block', '100 mm hollow block', 'طابوق مفرغ 100', 'بلوك 100'],
  },
  {
    key: '06_rcc_lintel_doors_windows',
    categoryId: '06',
    nameEn: 'RCC Lintel for Doors & Windows',
    nameAr: 'عتب خرسانة مسلحة للأبواب والشبابيك',
    unit: 'Item',
    rate: 11300,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'rcc lintel for doors & windows',
      'rcc lintel',
      'lintel',
      'عتب خرسانة',
      'أعتاب',
    ],
  },

  // Section 07.1: Finishing Works - Walls Works
  {
    key: '07_1_internal_plaster',
    categoryId: '07',
    subCategory: '7.1',
    nameEn: 'Internal Plaster',
    nameAr: 'أعمال اللياسة الداخلية',
    unit: 'm2',
    rate: 30,
    psRate: null,
    byOwner: false,
    matchPhrases: ['internal plaster', 'لياسة داخلية', 'بلاستر داخلي'],
  },
  {
    key: '07_1_external_plaster',
    categoryId: '07',
    subCategory: '7.1',
    nameEn: 'External Plaster',
    nameAr: 'أعمال اللياسة الخارجية',
    unit: 'm2',
    rate: 35,
    psRate: null,
    byOwner: false,
    matchPhrases: ['external plaster', 'لياسة خارجية', 'بلاستر خارجي'],
  },
  {
    key: '07_1_internal_paint_national_emulsion',
    categoryId: '07',
    subCategory: '7.1',
    nameEn: 'Internal Paint (National Emulsion)',
    nameAr: 'دهانات داخلية (ناشيونال إملشن)',
    unit: 'm2',
    rate: 32,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'internal paint (national emulsion)',
      'national emulsion',
      'internal paint',
      'دهان داخلي',
      'دهانات داخلية',
    ],
  },
  {
    key: '07_1_external_paint_national_acrylic_epoxy',
    categoryId: '07',
    subCategory: '7.1',
    nameEn: 'External Paint (National Acrylic Epoxy)',
    nameAr: 'دهانات خارجية (ناشيونال أكريليك إيبوكسي)',
    unit: 'm2',
    rate: 37,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'external paint (national acrylic epoxy)',
      'national acrylic epoxy',
      'external paint',
      'دهان خارجي',
      'دهانات خارجية',
    ],
  },

  // Section 07.2: Finishing Works - Flooring Works
  {
    key: '07_2_marble_external_stair_landing',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Marble External Stair Landing',
    nameAr: 'رخام لبسطة الدرج الخارجي',
    unit: 'm2',
    rate: 160,
    psRate: 150,
    byOwner: false,
    matchPhrases: [
      'marble external stair landing',
      'stair landing',
      'بسطة الدرج',
      'رخام الدرج الخارجي',
    ],
  },
  {
    key: '07_2_marble_skirting_stair_steps',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Marble Skirting Stair Steps',
    nameAr: 'نعلة رخام لدرجات السلم',
    unit: 'LM',
    rate: 25,
    psRate: 30,
    byOwner: false,
    matchPhrases: [
      'marble skirting stair steps',
      'marble skirting',
      'نعلة رخام',
    ],
  },
  {
    key: '07_2_marble_stair_steps',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Marble Stair Steps',
    nameAr: 'رخام لدرجات السلم',
    unit: 'LM',
    rate: 160,
    psRate: 150,
    byOwner: false,
    matchPhrases: ['marble stair steps', 'stair steps', 'درجات السلم', 'رخام الدرج'],
  },
  {
    key: '07_2_ceramic_porcelain_kitchen_bath_flooring',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Ceramic & Porcelain Kitchen & Bath Flooring',
    nameAr: 'أرضيات سيراميك وبورسلان للمطابخ والحمامات',
    unit: 'm2',
    rate: 70,
    psRate: 30,
    byOwner: false,
    matchPhrases: [
      'ceramic & porcelain kitchen & bath flooring',
      'kitchen & bath flooring',
      'أرضيات سيراميك للمطابخ والحمامات',
      'سيراميك أرضيات حمام',
    ],
  },
  {
    key: '07_2_ceramic_wall_tiles_kitchen_bath',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Ceramic Wall Tiles Kitchen & Bath',
    nameAr: 'سيراميك جدران للمطابخ والحمامات',
    unit: 'm2',
    rate: 70,
    psRate: 30,
    byOwner: false,
    matchPhrases: [
      'ceramic wall tiles kitchen & bath',
      'ceramic wall tiles',
      'wall tiles',
      'سيراميك جدران',
      'بلاط جدران',
    ],
  },
  {
    key: '07_2_ceramic_porcelain_skirting',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Ceramic & Porcelain Skirting',
    nameAr: 'نعلة سيراميك وبورسلان',
    unit: 'LM',
    rate: 25,
    psRate: 15,
    byOwner: false,
    matchPhrases: [
      'ceramic & porcelain skirting',
      'ceramic skirting',
      'porcelain skirting',
      'نعلة سيراميك',
      'نعلة بورسلان',
    ],
  },
  {
    key: '07_2_ceramic_porcelain_flooring',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Ceramic & Porcelain Flooring',
    nameAr: 'أرضيات سيراميك وبورسلان',
    unit: 'm2',
    rate: 70,
    psRate: 45,
    byOwner: false,
    matchPhrases: [
      'ceramic & porcelain flooring',
      'porcelain flooring',
      'ceramic flooring',
      'أرضيات سيراميك وبورسلان',
      'أرضيات بورسلان',
    ],
  },
  {
    key: '07_2_marble_threshold',
    categoryId: '07',
    subCategory: '7.2',
    nameEn: 'Marble Threshold',
    nameAr: 'عتب رخام للأبواب والمداخل',
    unit: 'm2',
    rate: 100,
    psRate: 70,
    byOwner: false,
    matchPhrases: ['marble threshold', 'threshold', 'عتب رخام'],
  },

  // Section 07.3: Finishing Works - False Ceiling & Gypsum Works
  {
    key: '07_3_gypsum_board_decoration',
    categoryId: '07',
    subCategory: '7.3',
    nameEn: 'Gypsum Board & Decoration',
    nameAr: 'أعمال الجبس بورد والديكورات',
    unit: 'm2',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: [
      'gypsum board & decoration',
      'gypsum board',
      'gypsum ceiling',
      'جبس بورد',
      'أسقف جبسية',
    ],
  },
  {
    key: '07_3_false_ceiling_60x60_bathrooms',
    categoryId: '07',
    subCategory: '7.3',
    nameEn: '60x60 False Ceiling Tiles for Bathrooms',
    nameAr: 'أسقف مستعارة بلاطات 60×60 للحمامات',
    unit: 'm2',
    rate: 50,
    psRate: 45,
    byOwner: false,
    matchPhrases: [
      '60x60 false ceiling tiles for bathrooms',
      '60x60 false ceiling',
      'false ceiling tiles',
      'أسقف مستعارة',
      'بلاطات 60',
    ],
  },

  // Section 08: Waterproofing Works
  {
    key: '08_wet_area_waterproofing',
    categoryId: '08',
    nameEn: 'Wet Area Waterproofing (Bathrooms)',
    nameAr: 'عزل مائي للمناطق الرطبة والحمامات',
    unit: 'Item',
    rate: 5000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'wet area waterproofing (bathrooms)',
      'wet area waterproofing',
      'bathroom waterproofing',
      'عزل الحمامات',
      'عزل المناطق الرطبة',
    ],
  },
  {
    key: '08_roofing_combo_roof_system',
    categoryId: '08',
    nameEn: 'Roofing Combo Roof System',
    nameAr: 'نظام عزل الأسطح المتكامل (Combo Roof)',
    unit: 'm2',
    rate: 100,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'roofing combo roof system',
      'combo roof',
      'roof waterproofing',
      'عزل الأسطح',
      'كومبو روف',
    ],
  },

  // Section 09: Aluminum Works
  {
    key: '09_external_handrail',
    categoryId: '09',
    nameEn: 'External Handrail',
    nameAr: 'درابزين خارجي ألمنيوم وزجاج',
    unit: 'm2',
    rate: 550,
    psRate: 800,
    byOwner: false,
    matchPhrases: ['external handrail', 'handrail', 'balustrade', 'درابزين'],
  },
  {
    key: '09_aluminum_doors_windows',
    categoryId: '09',
    nameEn:
      'Aluminum Doors & Windows (Al Ghurair Full Umbrella 12cm Powder Coated, 6mm Double Glass)',
    nameAr:
      'أبواب ونوافذ ألمنيوم (الغرير فل أمبريلا 12 سم بودر كوتيد، زجاج مزدوج 6 مم)',
    unit: 'm2',
    rate: 680,
    psRate: 800,
    byOwner: false,
    matchPhrases: [
      'aluminum doors & windows',
      'al ghurair',
      'aluminum windows',
      'aluminum doors',
      'نوافذ ألمنيوم',
      'أبواب ونوافذ ألمنيوم',
    ],
  },

  // Section 10: Doors & Wood/Joinery Works
  {
    key: '10_main_entrance_door',
    categoryId: '10',
    nameEn: 'Main Entrance Door',
    nameAr: 'باب المدخل الرئيسي',
    unit: 'No.',
    rate: 8000,
    psRate: 8000,
    byOwner: false,
    matchPhrases: ['main entrance door', 'entrance door', 'باب المدخل الرئيسي'],
  },
  {
    key: '10_majlis_living_doors',
    categoryId: '10',
    nameEn: 'Majlis/Living Doors',
    nameAr: 'أبواب المجالس والصالات',
    unit: 'No.',
    rate: 5000,
    psRate: 5000,
    byOwner: false,
    matchPhrases: [
      'majlis/living doors',
      'majlis door',
      'living door',
      'أبواب المجالس',
      'باب المجلس',
    ],
  },
  {
    key: '10_bathroom_doors',
    categoryId: '10',
    nameEn: 'Bathroom Doors',
    nameAr: 'أبواب الحمامات',
    unit: 'No.',
    rate: 1200,
    psRate: 1200,
    byOwner: false,
    matchPhrases: ['bathroom doors', 'toilet door', 'أبواب الحمامات', 'باب حمام'],
  },
  {
    key: '10_bedroom_room_doors',
    categoryId: '10',
    nameEn: 'Bedroom & Room Doors',
    nameAr: 'أبواب غرف النوم والغرف',
    unit: 'No.',
    rate: 1600,
    psRate: 1600,
    byOwner: false,
    matchPhrases: [
      'bedroom & room doors',
      'bedroom door',
      'wooden door',
      'أبواب الغرف',
      'أبواب غرف النوم',
    ],
  },
  {
    key: '10_kitchen_laundry_dressing_cabinets',
    categoryId: '10',
    nameEn: 'Kitchen, Laundry & Dressing Cabinets',
    nameAr: 'خزائن المطابخ والغسيل وغرف الملابس',
    unit: 'Item',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: [
      'kitchen, laundry & dressing cabinets',
      'kitchen cabinet',
      'dressing cabinet',
      'wardrobe',
      'خزائن المطابخ',
      'غرف الملابس',
    ],
  },

  // Section 11: Electrical Works
  {
    key: '11_light_fittings_installation_only',
    categoryId: '11',
    nameEn: 'Light Fittings Installation Only (Supply by Owner)',
    nameAr: 'تركيب وحدات الإنارة فقط (التوريد على المالك)',
    unit: 'Item',
    rate: 35000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'light fittings installation only',
      'light fittings',
      'تركيب وحدات الإنارة',
      'وحدات الإنارة',
    ],
  },
  {
    key: '11_electrical_works_etihadwe',
    categoryId: '11',
    nameEn: 'Electrical Works & EtihadWE Approval/Connection',
    nameAr: 'الأعمال الكهربائية واعتماد وتوصيل هيئة الاتحاد (EtihadWE)',
    unit: 'Item',
    rate: 120000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'electrical works & etihadwe',
      'etihadwe',
      'electrical works',
      'الأعمال الكهربائية',
      'تمديدات كهربائية',
    ],
  },

  // Section 12: Etisalat / Telecom Works
  {
    key: '12_etisalat_telecom_works',
    categoryId: '12',
    nameEn: 'Etisalat / Telecom Works',
    nameAr: 'أعمال الاتصالات وتمديدات اتصالات',
    unit: 'Item',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: [
      'etisalat / telecom works',
      'etisalat',
      'telecom works',
      'أعمال الاتصالات',
      'اتصالات',
    ],
  },

  // Section 13: Plumbing & Sanitary Works
  {
    key: '13_two_septic_tanks_soakaways',
    categoryId: '13',
    nameEn: 'Two Septic Tanks & Two Soakaways',
    nameAr: 'عدد 2 خزان صرف صحي (سبتك) وعدد 2 بئر امتصاص',
    unit: 'Item',
    rate: 24000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'two septic tanks & two soakaways',
      'septic tank',
      'soakaway',
      'خزان صرف صحي',
      'بئر امتصاص',
    ],
  },
  {
    key: '13_water_tanks_grundfos_pumps',
    categoryId: '13',
    nameEn: 'Water Tanks & Grundfos Pumps (1x1500 Gal + 2 Pumps + 2x400 Gal)',
    nameAr: 'خزانات المياه ومضخات جراندفوس (1×1500 جالون + مضختان + 2×400 جالون)',
    unit: 'Item',
    rate: 36000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'water tanks & grundfos pumps',
      'grundfos',
      'water tank',
      'خزانات المياه',
      'مضخات',
    ],
  },
  {
    key: '13_sanitary_telecom_electrical_manholes',
    categoryId: '13',
    nameEn: 'Sanitary, Telecom & Electrical Manholes',
    nameAr: 'مناهيل الصرف الصحي والاتصالات والكهرباء',
    unit: 'No.',
    rate: 500,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'sanitary, telecom & electrical manholes',
      'manholes',
      'manhole',
      'مناهيل',
      'منهول',
    ],
  },
  {
    key: '13_water_heaters_sanitary_ware',
    categoryId: '13',
    nameEn: 'Water Heaters / Sanitary Ware / Wash Counter / Exhaust Fans',
    nameAr: 'سخانات المياه والأدوات الصحية والمغاسل ومراوح الشفط',
    unit: 'Item',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: [
      'water heaters / sanitary ware',
      'sanitary ware',
      'water heaters',
      'wash counter',
      'exhaust fans',
      'الأدوات الصحية',
      'سخانات المياه',
    ],
  },
  {
    key: '13_plumbing_drainage_installation',
    categoryId: '13',
    nameEn: 'Plumbing & Drainage Installation',
    nameAr: 'تمديدات وأعمال التغذية والصرف الصحي',
    unit: 'Item',
    rate: 112000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'plumbing & drainage installation',
      'plumbing & sanitary',
      'drainage installation',
      'أعمال الصرف',
      'التمديدات الصحية',
    ],
  },

  // Section 14: Gas Works
  {
    key: '14_gas_works',
    categoryId: '14',
    nameEn: 'Gas Works',
    nameAr: 'أعمال تمديدات الغاز',
    unit: 'Item',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: ['gas works', 'lpg', 'gas piping', 'أعمال الغاز', 'تمديدات الغاز'],
  },

  // Section 15: Air Conditioning Works
  {
    key: '15_ac_civil_works',
    categoryId: '15',
    nameEn: 'Air Conditioning Civil Works',
    nameAr: 'الأعمال المدنية والتأسيسية للتكييف',
    unit: 'Item',
    rate: 15000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'air conditioning civil works',
      'ac civil works',
      'أعمال مدنية للتكييف',
      'تأسيس التكييف',
    ],
  },
  {
    key: '15_ac_equipment_installation',
    categoryId: '15',
    nameEn: 'Air Conditioning Equipment & Installation',
    nameAr: 'توريد وتركيب أجهزة ومعدات التكييف',
    unit: 'Item',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: [
      'air conditioning equipment & installation',
      'air conditioning equipment',
      'hvac',
      'أعمال التكييف',
      'أجهزة التكييف',
    ],
  },

  // Section 16: External Works & Boundary Wall
  {
    key: '16_6cm_interlock_footpath',
    categoryId: '16',
    nameEn: '6cm Interlock for Footpath',
    nameAr: 'إنترلوك سماكة 6 سم للأرصفة والممرات',
    unit: 'm2',
    rate: 0,
    psRate: 25,
    byOwner: true,
    matchPhrases: ['6cm interlock for footpath', 'interlock', 'إنترلوك'],
  },
  {
    key: '16_kerbstone_works',
    categoryId: '16',
    nameEn: 'Kerbstone Works',
    nameAr: 'أعمال الكربستون (حجر الرصيف)',
    unit: 'LM',
    rate: 0,
    psRate: 18,
    byOwner: true,
    matchPhrases: ['kerbstone works', 'kerbstone', 'curbstone', 'كربستون'],
  },
  {
    key: '16_smoke_detector_hasantak',
    categoryId: '16',
    nameEn: 'Smoke Detector (HASANTAK)',
    nameAr: 'كواشف الدخان ونظام حصنتك (HASANTAK)',
    unit: 'Item',
    rate: 0,
    psRate: null,
    byOwner: true,
    matchPhrases: [
      'smoke detector (hasantak)',
      'hasantak',
      'smoke detector',
      'حصنتك',
      'كواشف الدخان',
    ],
  },
  {
    key: '16_spiral_staircase_villa',
    categoryId: '16',
    nameEn: 'Spiral Staircase for Villa',
    nameAr: 'درج حلزوني للفيلا',
    unit: 'No.',
    rate: 7000,
    psRate: null,
    byOwner: false,
    matchPhrases: ['spiral staircase for villa', 'spiral staircase', 'درج حلزوني'],
  },
  {
    key: '16_vertical_ladder_service_blocks',
    categoryId: '16',
    nameEn: 'Vertical Ladder for Service Blocks',
    nameAr: 'سلم عمودي لملاحق الخدمات',
    unit: 'No.',
    rate: 3000,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'vertical ladder for service blocks',
      'vertical ladder',
      'سلم عمودي',
    ],
  },
  {
    key: '16_compound_boundary_wall',
    categoryId: '16',
    nameEn: 'Compound/Boundary Wall (4 Sides)',
    nameAr: 'السور الخارجي للمجمع / الفيلا (4 جهات)',
    unit: 'LM',
    rate: 576,
    psRate: null,
    byOwner: false,
    matchPhrases: [
      'compound/boundary wall',
      'boundary wall',
      'compound wall',
      'perimeter wall',
      'السور الخارجي',
      'أعمال السور',
    ],
  },
  {
    key: '16_passenger_gate',
    categoryId: '16',
    nameEn: 'Passenger Gate',
    nameAr: 'بوابة المشاة والأفراد',
    unit: 'Item',
    rate: 3000,
    psRate: 2000,
    byOwner: false,
    matchPhrases: ['passenger gate', 'pedestrian gate', 'بوابة المشاة', 'بوابة الأفراد'],
  },
  {
    key: '16_main_gate',
    categoryId: '16',
    nameEn: 'Main Gate',
    nameAr: 'البوابة الرئيسية للسيارات',
    unit: 'Item',
    rate: 10000,
    psRate: 9000,
    byOwner: false,
    matchPhrases: ['main gate', 'sliding gate', 'البوابة الرئيسية', 'بوابة السيارات'],
  },
];

export function normalizeApprovedUnit(rawUnit: unknown): ApprovedBoqUnit {
  const cleaned = String(rawUnit ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  const lower = cleaned.toLowerCase();

  if (
    lower === 'ls' ||
    lower === 'l.s' ||
    lower === 'l.s.' ||
    lower.includes('lump') ||
    cleaned.includes('مقطوع')
  ) {
    return 'LS';
  }
  if (
    lower === 'm3' ||
    lower === 'm³' ||
    lower === 'cbm' ||
    lower === 'cu.m' ||
    lower === 'cum' ||
    cleaned.includes('م3') ||
    cleaned.includes('م³') ||
    cleaned.includes('مكعب')
  ) {
    return 'm3';
  }
  if (
    lower === 'm2' ||
    lower === 'm²' ||
    lower === 'sqm' ||
    lower === 'sq.m' ||
    cleaned.includes('م2') ||
    cleaned.includes('م²') ||
    cleaned.includes('مربع')
  ) {
    return 'm2';
  }
  if (lower === 'r.m.' || lower === 'r.m' || lower === 'rm' || lower.includes('run meter')) {
    return 'R.M.';
  }
  if (
    lower === 'lm' ||
    lower === 'l.m' ||
    lower === 'l.m.' ||
    lower === 'm.l' ||
    lower === 'ml' ||
    lower.includes('linear') ||
    cleaned.includes('م.ط') ||
    cleaned.includes('طولي')
  ) {
    return 'LM';
  }
  if (
    lower === 'no.' ||
    lower === 'no' ||
    lower === 'nos' ||
    lower === 'nos.' ||
    lower === 'nr' ||
    lower === 'pcs' ||
    lower === 'pc' ||
    lower === 'ea' ||
    lower === 'each' ||
    cleaned.includes('عدد') ||
    cleaned.includes('قطعة') ||
    cleaned.includes('حبة')
  ) {
    return 'No.';
  }
  if (
    lower === 'item' ||
    lower === 'set' ||
    lower === 'system' ||
    lower === 'lot' ||
    cleaned.includes('بند')
  ) {
    return 'Item';
  }

  return 'Item';
}

export function matchReferenceCatalogItem(
  nameEn: string,
  nameAr: string,
  preferredCategoryId?: string
): ReferenceCatalogEntry | null {
  const haystack = `${nameEn} ${nameAr}`.toLowerCase();
  let bestEntry: ReferenceCatalogEntry | null = null;
  let bestScore = 0;

  for (const entry of REFERENCE_BOQ_CATALOG) {
    let score = 0;
    for (const phrase of entry.matchPhrases) {
      const p = phrase.toLowerCase();
      if (haystack.includes(p)) {
        score = Math.max(score, p.length);
      }
    }
    if (score > 0 && preferredCategoryId && entry.categoryId === preferredCategoryId) {
      score += 4;
    }
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  return bestEntry;
}

export function normalizeSnCode(rawSn: string | undefined): string {
  if (!rawSn) return '';
  return rawSn
    .trim()
    .split('.')
    .map((part) => {
      const n = Number(part);
      return Number.isFinite(n) && /^\d+$/.test(part) ? String(n) : part;
    })
    .join('.');
}

const CATALOG_SN_MAP = new Map<string, string>();
const CATALOG_ORDER_MAP = new Map<string, number>();

(() => {
  const sectionCounters = new Map<string, number>();
  REFERENCE_BOQ_CATALOG.forEach((entry, globalIndex) => {
    const bucket = entry.subCategory
      ? entry.subCategory
      : String(Number(entry.categoryId));
    const nextNum = (sectionCounters.get(bucket) ?? 0) + 1;
    sectionCounters.set(bucket, nextNum);
    CATALOG_SN_MAP.set(entry.key, `${bucket}.${nextNum}`);
    CATALOG_ORDER_MAP.set(entry.key, globalIndex);
  });
})();

export function getCatalogSnForKey(key: string | undefined): string | undefined {
  if (!key) return undefined;
  return CATALOG_SN_MAP.get(key);
}

export function getCatalogOrderForKey(key: string | undefined): number {
  if (!key) return Number.MAX_SAFE_INTEGER;
  return CATALOG_ORDER_MAP.get(key) ?? Number.MAX_SAFE_INTEGER;
}

export function getCatalogEntryByKeyOrSn(
  catalogKey?: string,
  snCode?: string
): ReferenceCatalogEntry | null {
  if (catalogKey) {
    const cleanKey = catalogKey.trim();
    const byKey = REFERENCE_BOQ_CATALOG.find((e) => e.key === cleanKey);
    if (byKey) return byKey;
  }
  if (snCode) {
    const cleanSn = normalizeSnCode(snCode);
    for (const entry of REFERENCE_BOQ_CATALOG) {
      if (CATALOG_SN_MAP.get(entry.key) === cleanSn) {
        return entry;
      }
    }
  }
  return null;
}

export function buildServerReferencePromptGuide(): string {
  const grouped = new Map<string, string[]>();
  for (const entry of REFERENCE_BOQ_CATALOG) {
    const list = grouped.get(entry.categoryId) ?? [];
    const sn = CATALOG_SN_MAP.get(entry.key) ?? '';
    const subTag = entry.subCategory ? `[${entry.subCategory}] ` : '';
    const rateTag = entry.byOwner ? 'by_owner' : `${entry.rate} AED/${entry.unit}`;
    const psTag = entry.psRate !== null ? ` (P.S ${entry.psRate})` : '';
    list.push(
      `${sn ? `[SN ${sn} | key=${entry.key}] ` : ''}${subTag}${entry.nameEn} | ${entry.nameAr} = ${rateTag}${psTag}`
    );
    grouped.set(entry.categoryId, list);
  }

  return STANDARD_BOQ_CATEGORIES.map((cat) => {
    const items = grouped.get(cat.id) ?? [];
    return `${cat.code}. ${cat.nameEn} | ${cat.nameAr}: ${items.join('; ')}`;
  }).join('\n');
}
