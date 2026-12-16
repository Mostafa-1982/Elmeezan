export type Language = 'ar' | 'en';
export type ThemeMode = 'dark' | 'light';
export type WorkspaceMode = 'boq' | 'bim' | 'split';
export type BimDimensionMode = '3d' | '4d' | '5d';

export interface TranslationBundle {
  brandAr: string;
  brandEn: string;
  brandSubtitle: string;
  modes: {
    boq: string;
    bim: string;
    split: string;
  };
  theme: {
    toLight: string;
    toDark: string;
  };
  langToggle: string;
  exports: {
    exportExcel: string;
    exportPdf: string;
    exportingPdf: string;
  };
  boq: {
    sectionTitle: string;
    sectionSubtitle: string;
    disciplineLabel: string;
    dropTitle: string;
    dropHint: string;
    browseBtn: string;
    analyzingPrefix: string;
    pdfOnlyError: string;
    uploadedFilesTitle: string;
    clearAllBtn: string;
    confirmClearText: string;
    kpiTotalItems: string;
    kpiSubtotal: string;
    kpiVat: string;
    kpiGrandTotal: string;
    filters: {
      all: string;
      needs_audit: string;
      estimated: string;
      by_owner: string;
      priced: string;
    };
    searchPlaceholder: string;
    expandAll: string;
    collapseAll: string;
    hideEmptyCats: string;
    showEmptyCats: string;
    boqTableTitle: string;
    boqEmptyTitle: string;
    boqEmptyDesc: string;
    colCode: string;
    colDesc: string;
    colUnit: string;
    colQty: string;
    colPsPc: string;
    colUnitPrice: string;
    colStatusToggle: string;
    colTotal: string;
    statusPricedBtn: string;
    statusByOwnerBtn: string;
    auditLabels: {
      needs_audit: string;
      estimated: string;
      by_owner: string;
      priced: string;
    };
    sourceLabel: string;
    pageLabel: string;
    conflictAlertTitle: string;
    confirmAuditBtn: string;
    itemsUnit: string;
    conflictsUnit: string;
    progressLabelPrefix: string;
    progressPageOf: string;
    progressSplitting: string;
    progressPngMode: string;
    progressRetrying: string;
    failedPagesTitle: string;
    retryFailedPageBtn: string;
    retryingPageText: string;
    dismissFailedPageBtn: string;
    clearDraftBtn: string;
    confirmClearDraftText: string;
    draftSavedLabel: string;
    queueTitle: string;
    queueEmptyHint: string;
    queueValidating: string;
    startTakeoffBtn: string;
    pauseTakeoffBtn: string;
    pausedStatusBanner: string;
    duplicatePromptTitle: string;
    addDuplicateBtn: string;
    skipDuplicateBtn: string;
    removeQueuedBtn: string;
    reattachFileBtn: string;
    queueStatuses: {
      queued: string;
      processing: string;
      paused: string;
      completed: string;
    };
    pagesCountUnit: string;
    filesCountUnit: string;
  };
  bim: {
    sectionTitle: string;
    sectionSubtitle: string;
    dimensions: {
      '3d': string;
      '4d': string;
      '5d': string;
    };
    cameras: {
      iso: string;
      top: string;
      front: string;
      reset: string;
    };
    zoomIn: string;
    zoomOut: string;
    timelineLabel: string;
    timelinePhasePrefix: string;
    costOverlayHint: string;
    sceneReadyHint: string;
    webglFallbackTitle: string;
    webglFallbackDesc: string;
    gridScaleLabel: string;
    typologyLabel: string;
    typologies: {
      auto: string;
      villa: string;
      warehouse: string;
      boundary_only: string;
    };
    playTimeline: string;
    pauseTimeline: string;
    phaseNames: string[];
    phaseValueLabel: string;
    awaitingBoqTitle: string;
    awaitingBoqDesc: string;
    selectedElementTitle: string;
    openInTableBtn: string;
    byOwnerZero: string;
    costLegendHigh: string;
    costLegendMid: string;
    costLegendLow: string;
    costLegendOwner: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationBundle> = {
  ar: {
    brandAr: 'الميزان',
    brandEn: 'AL MEEZAN',
    brandSubtitle: 'حساب الكميات الهندسية الذكية · BIM 3D & 5D',
    modes: {
      boq: 'حساب الكميات (BOQ & PDF)',
      bim: 'العرض التفاعلي (3D & 5D BIM)',
      split: 'العرض المزدوج (2D + 5D)',
    },
    theme: {
      toLight: 'التبديل للنمط الفاتح',
      toDark: 'التبديل للنمط الداكن',
    },
    langToggle: 'EN',
    exports: {
      exportExcel: 'تصدير Excel',
      exportPdf: 'تصدير PDF',
      exportingPdf: 'جارٍ التصدير...',
    },
    boq: {
      sectionTitle: 'حساب الكميات الهندسية وكتالوج الفئات الـ 16',
      sectionSubtitle:
        'ارفع ملف PDF مدمجاً أو عدة ملفات تخصصية ليتم استخلاص البنود ودمجها تراكمياً عبر Gemini API',
      disciplineLabel: 'تخصص المخططات المرفوعة',
      dropTitle: 'اسحب وأفلت ملف أو عدة ملفات PDF هندسية هنا',
      dropHint:
        'يدعم المخططات المعمارية، الإنشائية، الصحية، الكهربائية، التكييف، والدفاع المدني (دمج تراكمي بدون مسح)',
      browseBtn: 'اختيار ملفات PDF',
      analyzingPrefix: 'جارٍ تحليل المخططات بالذكاء الاصطناعي:',
      pdfOnlyError: 'يرجى اختيار ملفات بصيغة PDF صالحة فقط.',
      uploadedFilesTitle: 'اللوحات والملفات المعالجة',
      clearAllBtn: 'تفريغ الجدول',
      confirmClearText: 'تأكيد التفريغ؟',
      kpiTotalItems: 'إجمالي البنود',
      kpiSubtotal: 'الإجمالي قبل الضريبة',
      kpiVat: 'ضريبة 5% VAT',
      kpiGrandTotal: 'الإجمالي الشامل AED',
      filters: {
        all: 'الكل',
        needs_audit: 'يحتاج تدقيق',
        estimated: 'تقديري',
        by_owner: 'على المالك',
        priced: 'مسعّر',
      },
      searchPlaceholder: 'بحث بالكود أو اسم البند...',
      expandAll: 'توسيع الكل',
      collapseAll: 'طي الكل',
      hideEmptyCats: 'إخفاء الفئات الفارغة',
      showEmptyCats: 'إظهار الفئات الـ 16 كاملة',
      boqTableTitle: 'الكتالوج القياسي الـ 16 فئة',
      boqEmptyTitle: 'كتالوج الكميات بانتظار تحليل أول ملف PDF',
      boqEmptyDesc:
        'اسحب ملفاً واحداً أو عدة ملفات PDF أعلاه ليقوم محرك الميزان باستخلاص البنود وتوجيهها تلقائياً إلى الفئات الـ 16 مع منع التكرار.',
      colCode: 'الكود',
      colDesc: 'البند (عربي / إنجليزي)',
      colUnit: 'الوحدة',
      colQty: 'الكمية',
      colPsPc: 'مرجع PS/PC',
      colUnitPrice: 'سعر الوحدة (AED)',
      colStatusToggle: 'المسؤولية / الحالة',
      colTotal: 'الإجمالي (AED)',
      statusPricedBtn: 'مسعّر',
      statusByOwnerBtn: 'على المالك = 0.00',
      auditLabels: {
        needs_audit: 'يحتاج تدقيق',
        estimated: 'تقديري',
        by_owner: 'على المالك',
        priced: 'مسعّر',
      },
      sourceLabel: 'المصدر:',
      pageLabel: 'ص',
      conflictAlertTitle: 'تنبيه تعارض بين اللوحات (تم منع التكرار)',
      confirmAuditBtn: 'اعتماد الكمية',
      itemsUnit: 'بند',
      conflictsUnit: 'تعارض',
      progressLabelPrefix: 'جاري تحليل',
      progressPageOf: 'صفحة',
      progressSplitting: 'جاري التحقق من سلامة الملف وتقسيم الصفحات...',
      progressPngMode: 'ضغط الصفحة كصورة عالية الدقة لتفادي 413',
      progressRetrying: 'إعادة المحاولة التلقائية',
      failedPagesTitle: 'صفحات تعذر تحليلها (يمكنك إعادة محاولة كل صفحة على حدة دون فقدان البنود المستخرجة)',
      retryFailedPageBtn: 'إعادة تحليل هذه الصفحة فقط',
      retryingPageText: 'جاري إعادة التحليل...',
      dismissFailedPageBtn: 'تجاهل',
      clearDraftBtn: 'مسح المسودة / مشروع جديد',
      confirmClearDraftText: 'تأكيد مسح المسودة؟',
      draftSavedLabel: 'تم حفظ المسودة محلياً تلقائياً',
      queueTitle: 'المخططات المرفقة الجاهزة للتحليل',
      queueEmptyHint:
        'أضف ملف PDF واحداً أو عدة ملفات أعلاه، حدّد تخصص كل ملف، ثم اضغط على زر بدء الحساب.',
      queueValidating: 'جاري قراءة الملفات والتحقق من عدد الصفحات محلياً...',
      startTakeoffBtn: 'بدء حساب الكميات لجميع المخططات',
      pauseTakeoffBtn: 'إيقاف مؤقت',
      pausedStatusBanner:
        'تم إيقاف التحليل مؤقتاً مع الاحتفاظ بجميع البنود المستخرجة. يمكنك استئناف الصفحات المتبقية في أي وقت.',
      duplicatePromptTitle: 'تم اكتشاف ملفات مكررة بنفس الاسم والحجم في القائمة:',
      addDuplicateBtn: 'إضافة رغم التكرار',
      skipDuplicateBtn: 'تجاهل المكرر',
      removeQueuedBtn: 'إزالة الملف من القائمة',
      reattachFileBtn: 'إعادة إرفاق الملف للمتابعة',
      queueStatuses: {
        queued: 'جاهز للتحليل',
        processing: 'جاري التحليل...',
        paused: 'متوقف مؤقتاً',
        completed: 'مكتمل',
      },
      pagesCountUnit: 'صفحة',
      filesCountUnit: 'ملفات',
    },
    bim: {
      sectionTitle: 'منصة العرض الهندسي التفاعلي (3D / 4D / 5D BIM)',
      sectionSubtitle: 'شبكة إحداثيات هندسية مضيئة مع تحكم حر بالكاميرا',
      dimensions: {
        '3d': '3D View',
        '4d': '4D Timeline',
        '5d': '5D Cost',
      },
      cameras: {
        iso: 'منظور متساوي',
        top: 'مسقط أفقي',
        front: 'واجهة أمامية',
        reset: 'إعادة ضبط',
      },
      zoomIn: 'تكبير',
      zoomOut: 'تصغير',
      timelineLabel: 'المرحلة الزمنية للبناء (4D)',
      timelinePhasePrefix: 'المرحلة',
      costOverlayHint: 'وضع تحليل التكلفة الخماسي (5D): ترميز لوني حسب الكلفة',
      sceneReadyHint: 'اسحب للتدوير · مرر للتكبير · زر الفأرة الأيمن للتحريك',
      webglFallbackTitle: 'تعذر تهيئة عرض WebGL ثلاثي الأبعاد',
      webglFallbackDesc: 'يرجى تفعيل تسريع الرسوميات في المتصفح لعرض نموذج BIM التفاعلي.',
      gridScaleLabel: 'المقياس: 1 وحدة = 1.00 م',
      typologyLabel: 'نمط المجسم',
      typologies: {
        auto: 'تلقائي من المخطط',
        villa: 'فيلا سكنية',
        warehouse: 'مستودع / شبرة',
        boundary_only: 'سور خارجي / ملحق فقط',
      },
      playTimeline: 'تشغيل المحاكاة',
      pauseTimeline: 'إيقاف مؤقت',
      phaseNames: [
        '1. التمهيد والأساسات والشدادات',
        '2. الهيكل الإنشائي والأعمدة والأسقف',
        '3. المباني والواجهات والأبواب والنوافذ',
        '4. التشطيبات والأنظمة الكهروميكانيكية',
        '5. السور والبوابات وحصنتك واللاندسكيب',
      ],
      phaseValueLabel: 'تكلفة المرحلة التراكمية',
      awaitingBoqTitle: 'المجسم بانتظار كميات المقايسة (> 0)',
      awaitingBoqDesc:
        'يتشكل النموذج ثلاثي الأبعاد تلقائياً بمجرد استخلاص بنود ذات كميات أكبر من 0 في جدول الكميات.',
      selectedElementTitle: 'العنصر المحدد (5D)',
      openInTableBtn: 'فتح البند في الجدول',
      byOwnerZero: 'على المالك = 0.00 AED',
      costLegendHigh: 'كلفة مرتفعة',
      costLegendMid: 'كلفة متوسطة',
      costLegendLow: 'كلفة قياسية',
      costLegendOwner: 'على المالك',
    },
  },
  en: {
    brandAr: 'الميزان',
    brandEn: 'AL MEEZAN',
    brandSubtitle: 'Smart Quantity Takeoff · 3D & 5D BIM',
    modes: {
      boq: 'BOQ & PDF Takeoff',
      bim: '3D & 5D BIM Viewer',
      split: 'Split Screen (2D + 5D)',
    },
    theme: {
      toLight: 'Switch to Light Mode',
      toDark: 'Switch to Dark Mode',
    },
    langToggle: 'AR',
    exports: {
      exportExcel: 'Export Excel',
      exportPdf: 'Export PDF',
      exportingPdf: 'Exporting...',
    },
    boq: {
      sectionTitle: 'Quantity Takeoff & 16-Category Standard Catalog',
      sectionSubtitle:
        'Upload one combined PDF or multiple discipline PDFs for cumulative Gemini AI extraction',
      disciplineLabel: 'Drawing Discipline',
      dropTitle: 'Drag & drop one or multiple engineering PDFs here',
      dropHint:
        'Supports Architectural, Structural, Plumbing, Electrical, HVAC & Civil Defense sheets (cumulative merge)',
      browseBtn: 'Select PDF Files',
      analyzingPrefix: 'Analyzing engineering sheets with AI:',
      pdfOnlyError: 'Please select valid PDF files only.',
      uploadedFilesTitle: 'Processed Drawings',
      clearAllBtn: 'Clear BOQ',
      confirmClearText: 'Confirm Clear?',
      kpiTotalItems: 'Total Items',
      kpiSubtotal: 'Subtotal (Excl. VAT)',
      kpiVat: '5% VAT',
      kpiGrandTotal: 'Grand Total (AED)',
      filters: {
        all: 'All',
        needs_audit: 'Needs Audit',
        estimated: 'Estimated',
        by_owner: 'By Owner',
        priced: 'Priced',
      },
      searchPlaceholder: 'Search by item code or name...',
      expandAll: 'Expand All',
      collapseAll: 'Collapse All',
      hideEmptyCats: 'Hide Empty Categories',
      showEmptyCats: 'Show All 16 Categories',
      boqTableTitle: '16-Category Standard BOQ Catalog',
      boqEmptyTitle: 'BOQ catalog awaiting first PDF drawing',
      boqEmptyDesc:
        'Drop one or more engineering PDFs above to extract, classify into the 16 categories, and prevent duplicate shared items.',
      colCode: 'Code',
      colDesc: 'Item (AR / EN)',
      colUnit: 'Unit',
      colQty: 'Qty',
      colPsPc: 'PS/PC Ref',
      colUnitPrice: 'Unit Rate (AED)',
      colStatusToggle: 'Responsibility / Status',
      colTotal: 'Amount (AED)',
      statusPricedBtn: 'Priced',
      statusByOwnerBtn: 'By Owner = 0.00',
      auditLabels: {
        needs_audit: 'Needs Audit',
        estimated: 'Estimated',
        by_owner: 'By Owner',
        priced: 'Priced',
      },
      sourceLabel: 'Source:',
      pageLabel: 'p.',
      conflictAlertTitle: 'Cross-Sheet Overlap Alert (Duplicate Prevented)',
      confirmAuditBtn: 'Confirm Qty',
      itemsUnit: 'items',
      conflictsUnit: 'conflicts',
      progressLabelPrefix: 'Analyzing',
      progressPageOf: 'Page',
      progressSplitting: 'Validating PDF and splitting pages locally...',
      progressPngMode: 'Page rasterized to high-DPI PNG to prevent 413',
      progressRetrying: 'Auto-retrying',
      failedPagesTitle: 'Failed Pages (Retry individual pages without losing extracted BOQ items)',
      retryFailedPageBtn: 'Retry This Page Only',
      retryingPageText: 'Retrying page...',
      dismissFailedPageBtn: 'Dismiss',
      clearDraftBtn: 'Clear Draft / New Project',
      confirmClearDraftText: 'Confirm Clear Draft?',
      draftSavedLabel: 'Draft saved locally automatically',
      queueTitle: 'Attached Drawings Ready for Analysis',
      queueEmptyHint:
        'Add one or more PDF files above, choose each file discipline, then click Start Takeoff.',
      queueValidating: 'Reading PDF files and counting pages locally...',
      startTakeoffBtn: 'Start Quantity Takeoff for All Drawings',
      pauseTakeoffBtn: 'Pause',
      pausedStatusBanner:
        'Analysis paused while keeping all extracted BOQ items. Resume remaining pages anytime.',
      duplicatePromptTitle: 'Duplicate file(s) with identical name & size detected:',
      addDuplicateBtn: 'Add Anyway',
      skipDuplicateBtn: 'Skip Duplicate',
      removeQueuedBtn: 'Remove from Queue',
      reattachFileBtn: 'Re-attach File to Resume',
      queueStatuses: {
        queued: 'Queued',
        processing: 'Analyzing...',
        paused: 'Paused',
        completed: 'Completed',
      },
      pagesCountUnit: 'pages',
      filesCountUnit: 'files',
    },
    bim: {
      sectionTitle: 'Interactive 3D / 4D / 5D BIM Viewport',
      sectionSubtitle: 'Illuminated blueprint coordinate grid with full orbit camera',
      dimensions: {
        '3d': '3D View',
        '4d': '4D Timeline',
        '5d': '5D Cost',
      },
      cameras: {
        iso: 'Isometric',
        top: 'Top Plan',
        front: 'Elevation',
        reset: 'Reset View',
      },
      zoomIn: 'Zoom In',
      zoomOut: 'Zoom Out',
      timelineLabel: 'Construction Phase (4D)',
      timelinePhasePrefix: 'Phase',
      costOverlayHint: '5D Cost Mode Active: Color-coded structural cost zones',
      sceneReadyHint: 'Drag to orbit · Scroll to zoom · Right-click to pan',
      webglFallbackTitle: '3D WebGL Viewport Unavailable',
      webglFallbackDesc: 'Please enable hardware graphics acceleration to inspect the BIM scene.',
      gridScaleLabel: 'Scale: 1 Unit = 1.00 m',
      typologyLabel: 'Model Type',
      typologies: {
        auto: 'Auto (From BOQ)',
        villa: 'Residential Villa',
        warehouse: 'Warehouse / Shed',
        boundary_only: 'Boundary Wall / Annex Only',
      },
      playTimeline: 'Play 4D',
      pauseTimeline: 'Pause',
      phaseNames: [
        '1. Site Prep, Earthworks & Tie-Beams',
        '2. Structural Frame, Columns & Slabs',
        '3. Masonry, Cladding, Doors & Windows',
        '4. Finishes, MEP & HVAC Systems',
        '5. Boundary Wall, Gates, HASANTAK & Site',
      ],
      phaseValueLabel: 'Cumulative Phase Cost',
      awaitingBoqTitle: '3D Model Awaiting Active BOQ Quantities (> 0)',
      awaitingBoqDesc:
        'Dynamic 3D geometry generates automatically once BOQ items with quantity > 0 are loaded.',
      selectedElementTitle: 'Selected Element (5D)',
      openInTableBtn: 'Open in BOQ Table',
      byOwnerZero: 'By Owner = 0.00 AED',
      costLegendHigh: 'High Cost',
      costLegendMid: 'Medium Cost',
      costLegendLow: 'Standard Cost',
      costLegendOwner: 'By Owner',
    },
  },
};
