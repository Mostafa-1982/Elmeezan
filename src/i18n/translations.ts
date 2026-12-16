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
    printBoq: string;
    saveToClientFolder: string;
    savingToFolder: string;
  };
  projectInfo: {
    cardTitle: string;
    cardHint: string;
    clientName: string;
    clientPlaceholder: string;
    consultantName: string;
    consultantPlaceholder: string;
    projectDescription: string;
    projectDescPlaceholder: string;
    issueDate: string;
    folderSaveSuccess: string;
    folderFallbackDownload: string;
    folderSaveCancelled: string;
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
    colDescEn: string;
    colDescAr: string;
    colUnit: string;
    colPsPc: string;
    colQty: string;
    colDimensionFormula: string;
    colQuantitySource: string;
    colUnitPrice: string;
    colTotal: string;
    colStatusToggle: string;
    colSourcePage: string;
    sectionTotalLabel: string;
    subTotalExclVatLabel: string;
    vat5Label: string;
    grandTotalInclVatLabel: string;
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
    possibleDuplicateBadge: string;
    confirmAuditBtn: string;
    itemsUnit: string;
    conflictsUnit: string;
    approvalGateTitle: string;
    approvalGatePendingPrefix: string;
    approvalGateNeedsAuditLabel: string;
    approvalGateDuplicatesLabel: string;
    approvalGateReady: string;
    reviewPendingBtn: string;
    showAllFromGateBtn: string;
    plasterWithoutPaintAlert: string;
    jumpToSection07Btn: string;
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
    smartCompressionLabel: string;
    smartCompressionCompressing: string;
    saveCompressedFolderBtn: string;
    savingCompressedBtn: string;
    downloadSingleCompressedBtn: string;
    compressionSavedWord: string;
    compressionKeptOriginal: string;
    compressedSaveSuccess: string;
    compressedZipFallback: string;
    missingApiKeyTitle: string;
    openTempKeyModalBtn: string;
    tempKeyModalTitle: string;
    tempKeyModalDesc: string;
    tempKeyPlaceholder: string;
    tempKeySaveBtn: string;
    tempKeyClearBtn: string;
    tempKeyCloseBtn: string;
    zones: {
      mainBuilding: string;
      annexes: string;
      boundaryWall: string;
      allZones: string;
      expandZonesHint: string;
    };
    liveLink: {
      panelTitle: string;
      tabPdf: string;
      tabBim: string;
      closePanel: string;
      needsAuditBadge: string;
      drawHint: string;
      drawActiveLabel: string;
      toggleDrawBtn: string;
      cancelDrawBtn: string;
      clearManualBoxesBtn: string;
      noPdfBufferedTitle: string;
      noPdfBufferedDesc: string;
      reattachForPreviewBtn: string;
      detectedPagesTitle: string;
      primarySourceTag: string;
      viewPageBtn: string;
      boxTooltipPrefix: string;
      pageLoading: string;
    };
    previewMeasureBtn: string;
    measure: {
      toolbarTitle: string;
      vectorBadge: string;
      scannedBadge: string;
      calibrateBtn: string;
      addDetailScaleBtn: string;
      mainScaleLabel: string;
      detailDefaultPrefix: string;
      uncalibratedHint: string;
      knownLengthLabel: string;
      scaleLabelInput: string;
      saveScaleBtn: string;
      toolSelect: string;
      toolPolyline: string;
      toolPolygon: string;
      toolDeductOpening: string;
      toolCount: string;
      factorLabel: string;
      undoPointBtn: string;
      clearDraftMeasureBtn: string;
      finishShapeBtn: string;
      snapOnToggle: string;
      targetItemLabel: string;
      searchCatalogPlaceholder: string;
      targetZoneLabel: string;
      applyToBoqBtn: string;
      grossAreaLabel: string;
      openingsDeductedLabel: string;
      netAreaLabel: string;
      resultLabel: string;
      noScaleYetWarning: string;
      polylineHint: string;
      polygonHint: string;
      openingHint: string;
      countHint: string;
    };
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
    showAllLayersBtn: string;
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
      printBoq: 'طباعة BOQ',
      saveToClientFolder: 'حفظ في مجلد العميل',
      savingToFolder: 'جارٍ الحفظ...',
    },
    projectInfo: {
      cardTitle: 'بيانات المشروع للتصدير والطباعة',
      cardHint: 'تُدرج في أعلى ملف Excel ونسخة الطباعة، وتُستخدم في تسمية الملف ومجلد العميل تلقائياً',
      clientName: 'اسم العميل',
      clientPlaceholder: 'مثال: محمد علي المنصوري',
      consultantName: 'اسم الاستشاري',
      consultantPlaceholder: 'اختياري — يُعرض (—) إذا تُرك فارغاً',
      projectDescription: 'بيان المشروع',
      projectDescPlaceholder: 'مثال: فيلا سكنية أرضي + أول + سور خارجي',
      issueDate: 'تاريخ الإصدار',
      folderSaveSuccess: 'تم حفظ ملف BOQ وملف بيانات_المشروع.txt بنجاح داخل مجلد العميل:',
      folderFallbackDownload: 'متصفحك أو نافذة العرض لا تدعم اختيار المجلدات مباشرة؛ تم تنزيل ملف Excel مباشرةً:',
      folderSaveCancelled: 'تم إلغاء اختيار المجلد.',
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
      colCode: 'SN',
      colDescEn: 'DESCRIPTION (English)',
      colDescAr: 'الوصف (عربي)',
      colUnit: 'UNIT',
      colPsPc: 'P.S / P.C Rate (AED)',
      colQty: 'QTY',
      colDimensionFormula: 'معادلة القياس والأبعاد',
      colQuantitySource: 'مصدر الرقم',
      colUnitPrice: 'RATE (AED)',
      colTotal: 'TOTAL AMOUNT (AED)',
      colStatusToggle: 'الحالة',
      colSourcePage: 'رقم الصفحة المصدر',
      sectionTotalLabel: 'إجمالي القسم',
      subTotalExclVatLabel: 'SUB TOTAL EXCLUDING VAT · المجموع الفرعي قبل الضريبة',
      vat5Label: 'VAT 5% · ضريبة القيمة المضافة',
      grandTotalInclVatLabel: 'GRAND TOTAL INCLUDING 5% VAT · الإجمالي النهائي',
      statusPricedBtn: 'مسعّر',
      statusByOwnerBtn: 'على المالك',
      auditLabels: {
        needs_audit: 'يحتاج تدقيق',
        estimated: 'تقديري',
        by_owner: 'على المالك',
        priced: 'مسعّر',
      },
      sourceLabel: 'المصدر:',
      pageLabel: 'ص',
      conflictAlertTitle: 'تنبيه تعارض بين اللوحات (تم منع التكرار)',
      possibleDuplicateBadge: 'احتمال تكرار - راجع المرجع',
      confirmAuditBtn: 'اعتماد الكمية',
      itemsUnit: 'بند',
      conflictsUnit: 'تعارض',
      approvalGateTitle: 'بوابة الاعتماد قبل التصدير',
      approvalGatePendingPrefix: 'توجد بنود تتطلب مراجعة أو تدقيقاً قبل التصدير الرسمي:',
      approvalGateNeedsAuditLabel: 'يحتاج تدقيق',
      approvalGateDuplicatesLabel: 'احتمال تكرار - راجع المرجع',
      approvalGateReady: 'جميع البنود مدققة ومعتمدة وجاهزة للتصدير الرسمي.',
      reviewPendingBtn: 'تصفية البنود المعلقة للمراجعة',
      showAllFromGateBtn: 'عرض جميع البنود',
      plasterWithoutPaintAlert:
        'تنبيه اكتمال التشطيبات: وُجدت «لياسة داخلية» بكمية أكبر من 0 بينما «الدهان الداخلي» يساوي 0 — يرجى مراجعة القسم 07.1.',
      jumpToSection07Btn: 'مراجعة القسم 07',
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
      smartCompressionLabel: 'ضغط ذكي تلقائي مع الحفاظ على الدقة',
      smartCompressionCompressing: 'جاري فحص وضغط الملفات محلياً (Vector / Scanned)...',
      saveCompressedFolderBtn: 'حفظ الملفات المضغوطة في مجلد المشاريع',
      savingCompressedBtn: 'جارٍ الحفظ...',
      downloadSingleCompressedBtn: 'تنزيل المضغوط',
      compressionSavedWord: 'توفير',
      compressionKeptOriginal: 'تم الاحتفاظ بالأصل',
      compressedSaveSuccess: 'تم حفظ الملفات المضغوطة وملف بيانات_المشروع.txt في:',
      compressedZipFallback: 'تم تنزيل حزمة الملفات المضغوطة كملف ZIP:',
      missingApiKeyTitle:
        'مفتاح Gemini API غير مهيأ على الخادم، وتم إيقاف التحليل فوراً لتفادي تكرار الفشل. يمكنك إدخال مفتاح مؤقت للجلسة الحالية فقط.',
      openTempKeyModalBtn: 'إدخال مفتاح Gemini مؤقت',
      tempKeyModalTitle: 'إدخال مفتاح Gemini API مؤقت للجلسة',
      tempKeyModalDesc:
        'يُستخدم هذا المفتاح عند غياب متغير البيئة على الخادم، ويُحفظ محلياً في sessionStorage فقط لهذه الجلسة ولا يُرسل إلا لطلب تحليل المخططات.',
      tempKeyPlaceholder: 'أدخل مفتاح Gemini API (AIza...)',
      tempKeySaveBtn: 'حفظ للجلسة الحالية',
      tempKeyClearBtn: 'مسح المفتاح المؤقت',
      tempKeyCloseBtn: 'إغلاق',
      zones: {
        mainBuilding: 'مبنى رئيسي',
        annexes: 'ملاحق',
        boundaryWall: 'سور',
        allZones: 'كافة المناطق',
        expandZonesHint: 'تفصيل المناطق الثلاث',
      },
      liveLink: {
        panelTitle: 'معاينة الربط البصري ثنائي الاتجاه',
        tabPdf: 'مخطط PDF',
        tabBim: 'نموذج 3D BIM',
        closePanel: 'إغلاق المعاينة',
        needsAuditBadge: 'يحتاج تدقيق — حدد الموقع يدوياً',
        drawHint: 'اسحب بالمؤشر فوق اللوحة لرسم مربع تحديد جديد للمنطقة النشطة ويُحفظ تلقائياً.',
        drawActiveLabel: 'وضع التحديد اليدوي نشط',
        toggleDrawBtn: 'رسم مربع تحديد يدوي',
        cancelDrawBtn: 'إلغاء الرسم',
        clearManualBoxesBtn: 'مسح التحديدات اليدوية',
        noPdfBufferedTitle: 'ملف PDF المصدر غير محمّل في الذاكرة',
        noPdfBufferedDesc: 'أرفق ملف المخطط لعرض الصفحة وتفعيل التحديد التفاعلي على اللوحة.',
        reattachForPreviewBtn: 'إرفاق ملف PDF للمعاينة',
        detectedPagesTitle: 'الصفحات المرصودة لهذا البند',
        primarySourceTag: 'المصدر الرئيسي',
        viewPageBtn: 'عرض الصفحة',
        boxTooltipPrefix: 'اضغط للانتقال للبند:',
        pageLoading: 'جارٍ تحميل صفحة المخطط...',
      },
      previewMeasureBtn: 'معاينة وقياس',
      measure: {
        toolbarTitle: 'محرك القياس الهندسي',
        vectorBadge: 'Vector · التقاط زوايا مفعّل',
        scannedBadge: 'Scanned · قياس حر',
        calibrateBtn: 'معايرة المقياس',
        addDetailScaleBtn: '+ مقياس تفصيلة',
        mainScaleLabel: 'المقياس الرئيسي',
        detailDefaultPrefix: 'تفصيلة',
        uncalibratedHint: 'انقر نقطتين فوق بُعد معروف على اللوحة ثم أدخل طوله الحقيقي (بالمتر)',
        knownLengthLabel: 'الطول الحقيقي (م)',
        scaleLabelInput: 'اسم التفصيلة (اختياري)',
        saveScaleBtn: 'اعتماد المقياس',
        toolSelect: 'صندوق / عرض',
        toolPolyline: 'طول L.M.',
        toolPolygon: 'مساحة m²',
        toolDeductOpening: 'خصم فتحة',
        toolCount: 'عدّ نقاط No.',
        factorLabel: 'ارتفاع / سُمك / عمق (م)',
        undoPointBtn: 'تراجع نقطة',
        clearDraftMeasureBtn: 'مسح الرسم',
        finishShapeBtn: 'إنهاء الشكل',
        snapOnToggle: 'التقاط الزوايا',
        targetItemLabel: 'ربط بالبند (الكتالوج الـ 67)',
        searchCatalogPlaceholder: 'ابحث في البنود الـ 67...',
        targetZoneLabel: 'المنطقة',
        applyToBoqBtn: 'ربط وإضافة للبند والمنطقة',
        grossAreaLabel: 'إجمالي',
        openingsDeductedLabel: 'خصم فتحات',
        netAreaLabel: 'صافي',
        resultLabel: 'الناتج المحسوب',
        noScaleYetWarning: 'قم بمعايرة المقياس أولاً ليتم حساب الطول أو المساحة بالمتر بدقة',
        polylineHint: 'انقر على الزوايا لرسم مسار متعدد النقاط ثم اضغط «إنهاء الشكل»',
        polygonHint: 'انقر زوايا المضلع (3 نقاط فأكثر) ثم خصم الفتحات أو الربط بالبند',
        openingHint: 'انقر زوايا الفتحة المراد خصمها داخل المضلع (3 نقاط فأكثر) ثم «إنهاء الشكل»',
        countHint: 'انقر فوق كل عنصر في المخطط لتسجيل العدّ تلقائياً (1، 2، 3...)',
      },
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
      showAllLayersBtn: 'إظهار الكل',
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
      printBoq: 'Print BOQ',
      saveToClientFolder: 'Save to Client Folder',
      savingToFolder: 'Saving...',
    },
    projectInfo: {
      cardTitle: 'Project Metadata for Export & Print',
      cardHint: 'Included at the top of Excel/Print outputs and used for BOQ file naming & client folder save',
      clientName: 'Client Name',
      clientPlaceholder: 'e.g. Mohammed Ali Al Mansoori',
      consultantName: 'Consultant Name',
      consultantPlaceholder: 'Optional — displays (—) if empty',
      projectDescription: 'Project Description',
      projectDescPlaceholder: 'e.g. G+1 Residential Villa & Boundary Wall',
      issueDate: 'Issue Date',
      folderSaveSuccess: 'Saved BOQ Excel and بيانات_المشروع.txt into client folder:',
      folderFallbackDownload: 'Folder picker unavailable in this browser/frame; downloaded Excel directly:',
      folderSaveCancelled: 'Folder selection cancelled.',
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
      colCode: 'SN',
      colDescEn: 'DESCRIPTION (English)',
      colDescAr: 'الوصف (عربي)',
      colUnit: 'UNIT',
      colPsPc: 'P.S / P.C Rate (AED)',
      colQty: 'QTY',
      colDimensionFormula: 'Measurement Formula & Dims',
      colQuantitySource: 'Data Source',
      colUnitPrice: 'RATE (AED)',
      colTotal: 'TOTAL AMOUNT (AED)',
      colStatusToggle: 'Status',
      colSourcePage: 'Source Page',
      sectionTotalLabel: 'Section Total',
      subTotalExclVatLabel: 'SUB TOTAL EXCLUDING VAT',
      vat5Label: 'VAT 5%',
      grandTotalInclVatLabel: 'GRAND TOTAL INCLUDING 5% VAT',
      statusPricedBtn: 'Priced',
      statusByOwnerBtn: 'By Owner',
      auditLabels: {
        needs_audit: 'Needs Audit',
        estimated: 'Estimated',
        by_owner: 'By Owner',
        priced: 'Priced',
      },
      sourceLabel: 'Source:',
      pageLabel: 'p.',
      conflictAlertTitle: 'Cross-Sheet Overlap Alert (Duplicate Prevented)',
      possibleDuplicateBadge: 'Possible Duplicate - Review Ref',
      confirmAuditBtn: 'Confirm Qty',
      itemsUnit: 'items',
      conflictsUnit: 'conflicts',
      approvalGateTitle: 'Pre-Export Approval Gate',
      approvalGatePendingPrefix: 'Items requiring dimension audit or duplicate review before export:',
      approvalGateNeedsAuditLabel: 'Needs Audit',
      approvalGateDuplicatesLabel: 'Possible Duplicates',
      approvalGateReady: 'All BOQ items are verified and approved for official export.',
      reviewPendingBtn: 'Filter Pending Review',
      showAllFromGateBtn: 'Show All Items',
      plasterWithoutPaintAlert:
        'Finishing Alert: "Internal Plaster" quantity is > 0 while "Internal Paint" is 0 — please review Section 07.1.',
      jumpToSection07Btn: 'Review Section 07',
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
      smartCompressionLabel: 'Auto Smart Compression (Preserve Precision)',
      smartCompressionCompressing: 'Inspecting & compressing PDFs locally (Vector / Scanned)...',
      saveCompressedFolderBtn: 'Save Compressed Files to Projects Folder',
      savingCompressedBtn: 'Saving...',
      downloadSingleCompressedBtn: 'Download Compressed',
      compressionSavedWord: 'Saved',
      compressionKeptOriginal: 'Original Kept',
      compressedSaveSuccess: 'Saved compressed PDFs and بيانات_المشروع.txt to:',
      compressedZipFallback: 'Downloaded compressed drawings archive as ZIP:',
      missingApiKeyTitle:
        'Gemini API key is not configured on the server. Analysis halted immediately to prevent repeated failures; you may enter a session-only key.',
      openTempKeyModalBtn: 'Enter Temporary Gemini Key',
      tempKeyModalTitle: 'Temporary Session Gemini API Key',
      tempKeyModalDesc:
        'Used only when the server environment key is missing. Stored strictly in sessionStorage for this tab and sent only to drawing analysis requests.',
      tempKeyPlaceholder: 'Enter Gemini API key (AIza...)',
      tempKeySaveBtn: 'Save for Session',
      tempKeyClearBtn: 'Clear Key',
      tempKeyCloseBtn: 'Close',
      zones: {
        mainBuilding: 'Main Building',
        annexes: 'Annexes',
        boundaryWall: 'Boundary Wall',
        allZones: 'All Zones',
        expandZonesHint: '3-Zone Breakdown',
      },
      liveLink: {
        panelTitle: 'Bidirectional Live Dimension Link',
        tabPdf: 'PDF Sheet',
        tabBim: '3D BIM Model',
        closePanel: 'Close Preview',
        needsAuditBadge: 'Needs Audit — Draw Manual Box',
        drawHint: 'Drag over the sheet to draw a bounding box linked to the selected zone (saved locally).',
        drawActiveLabel: 'Manual Box Draw Active',
        toggleDrawBtn: 'Draw Bounding Box',
        cancelDrawBtn: 'Cancel Draw',
        clearManualBoxesBtn: 'Clear Manual Boxes',
        noPdfBufferedTitle: 'Source PDF Buffer Not Loaded',
        noPdfBufferedDesc: 'Re-attach the drawing PDF to render the sheet and inspect highlighted zones.',
        reattachForPreviewBtn: 'Attach PDF for Preview',
        detectedPagesTitle: 'Detected Pages for This Item',
        primarySourceTag: 'Primary Source',
        viewPageBtn: 'View Sheet',
        boxTooltipPrefix: 'Jump to BOQ item:',
        pageLoading: 'Rendering PDF sheet...',
      },
      previewMeasureBtn: 'Preview & Measure',
      measure: {
        toolbarTitle: 'Geometric PDF Take-Off',
        vectorBadge: 'Vector · Snap Active',
        scannedBadge: 'Scanned · Free Click',
        calibrateBtn: 'Calibrate Scale',
        addDetailScaleBtn: '+ Detail Scale',
        mainScaleLabel: 'Main Sheet Scale',
        detailDefaultPrefix: 'Detail',
        uncalibratedHint: 'Click 2 points across a known dimension, then enter its real length (m)',
        knownLengthLabel: 'Real Length (m)',
        scaleLabelInput: 'Detail Name (optional)',
        saveScaleBtn: 'Save Scale',
        toolSelect: 'Select / Box',
        toolPolyline: 'Length L.M.',
        toolPolygon: 'Area m²',
        toolDeductOpening: 'Deduct Opening',
        toolCount: 'Count No.',
        factorLabel: 'Height / Thick / Depth (m)',
        undoPointBtn: 'Undo Pt',
        clearDraftMeasureBtn: 'Clear',
        finishShapeBtn: 'Finish Shape',
        snapOnToggle: 'Vector Snap',
        targetItemLabel: 'Target BOQ Item (67 Catalog)',
        searchCatalogPlaceholder: 'Search 67 catalog items...',
        targetZoneLabel: 'Zone',
        applyToBoqBtn: 'Add to BOQ & Zone',
        grossAreaLabel: 'Gross',
        openingsDeductedLabel: 'Openings',
        netAreaLabel: 'Net',
        resultLabel: 'Measured Result',
        noScaleYetWarning: 'Calibrate sheet scale first to compute meters / m²',
        polylineHint: 'Click vertices to trace multi-point length, then click Finish Shape',
        polygonHint: 'Click boundary vertices (3+), optionally deduct openings, then apply',
        openingHint: 'Click cutout vertices (3+) inside the polygon, then click Finish Shape',
        countHint: 'Click each element symbol on the sheet to tally count (1, 2, 3...)',
      },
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
      showAllLayersBtn: 'Show All',
    },
  },
};
