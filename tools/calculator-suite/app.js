// Generated from downloads/Calculator_Suite_Free_v1.2.0.txt by qa/calculator-suite-build.mjs. Edit the download, not this file.
(() => {
  'use strict';
  const formatter = new Intl.NumberFormat('ar-EG', {maximumFractionDigits:2});
  const money = n => formatter.format(n) + ' جنيه';
  const finite = values => values.every(value => Number.isFinite(value) && value >= 0 && value <= 1e12);
  const storageKey = 'digital-execution:calculator-free:history:v1';
  const status = document.getElementById('history-status');
  const current = {pricing:null,break:null};
  let saved = [];
  let canPersist = true;
  const hasNumbers = (object, keys, maximum) =>
    object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === keys.length &&
    keys.every(key=>Object.prototype.hasOwnProperty.call(object,key) &&
      typeof object[key] === 'number' && Number.isFinite(object[key]) &&
      object[key] >= 0 && object[key] <= maximum);
  const validRecord = r => {
    if (!r || typeof r !== 'object' || Array.isArray(r) ||
      typeof r.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(r.at) ||
      Number.isNaN(Date.parse(r.at))) return false;
    if (r.tool === 'pricing') {
      return hasNumbers(r.inputs,['cost','shipping','extra','markup'],1e12) &&
        hasNumbers(r.outputs,['total','price','profit','margin'],1e15) &&
        r.outputs.margin <= 100;
    }
    if (r.tool === 'break') {
      return hasNumbers(r.inputs,['fixed','sale','variable'],1e12) &&
        hasNumbers(r.outputs,['contribution','units','revenue'],1e15) &&
        Number.isSafeInteger(r.outputs.units) && r.inputs.sale > r.inputs.variable;
    }
    return false;
  };
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) saved = parsed.filter(validRecord).slice(0,60);
  } catch { canPersist = false; }
  function message(text) { status.textContent = text; }
  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); canPersist = true; }
    catch { canPersist = false; message('متصفحك مش سامح بالحفظ الدائم هنا. نزّل ملف Excel قبل ما تقفل الصفحة عشان الحسابات متضيعش.'); }
  }
  function description(r) {
    return r.tool === 'pricing'
      ? 'سعر البيع: ' + money(r.outputs.price) + ' — مكسب القطعة: ' + money(r.outputs.profit)
      : 'نقطة التعادل: ' + formatter.format(r.outputs.units) + ' قطعة — مبيعات: ' + money(r.outputs.revenue);
  }
  function renderHistory() {
    const list = document.getElementById('history-list');
    const print = document.getElementById('print-rows');
    list.replaceChildren();
    print.replaceChildren();
    if (!saved.length) {
      const item = document.createElement('li');
      item.className = 'history-item';
      item.textContent = 'لسه مفيش حسابات محفوظة. جرّب تحسب واحفظ النتيجة.';
      list.append(item);
    }
    for (const r of saved) {
      const name = r.tool === 'pricing' ? 'تسعير منتج' : 'نقطة التعادل';
      const date = new Date(r.at).toLocaleString('ar-EG');
      const item = document.createElement('li');
      item.className = 'history-item';
      const top = document.createElement('div');
      const heading = document.createElement('strong');
      heading.textContent = name;
      const when = document.createElement('small');
      when.textContent = ' — ' + date;
      const outcome = document.createElement('span');
      outcome.textContent = description(r);
      top.append(heading, when);
      item.append(top, outcome);
      list.append(item);
      const tr = document.createElement('tr');
      for (const text of [date,name,description(r)]) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.append(td);
      }
      print.append(tr);
    }
    for(const id of ['export-excel','export-pdf','backup-save','clear-history']) document.getElementById(id).disabled = saved.length === 0;
  }
  function saveResult(kind) {
    const record = current[kind];
    if(!record) { message('احسب الأول، وبعدها دوس حفظ النتيجة.'); return; }
    saved.unshift({ ...record, at:new Date().toISOString() });
    saved = saved.slice(0,60);
    persist();
    renderHistory();
    if(canPersist) message('النتيجة اتحفظت على الجهاز ده. تقدر تطلع Excel أو PDF في أي وقت.');
  }
  document.getElementById('save-pricing').addEventListener('click',()=>saveResult('pricing'));
  document.getElementById('save-break').addEventListener('click',()=>saveResult('break'));
  for(const kind of ['pricing','break']) {
    document.getElementById(kind+'-form').addEventListener('input',()=>{
      current[kind] = null;
      document.getElementById('save-'+kind).disabled = true;
    });
  }
  document.getElementById('clear-history').addEventListener('click',()=>{
    if(!saved.length || !confirm('متأكد إنك عايز تمسح كل الحسابات المحفوظة على الجهاز ده؟')) return;
    saved = [];
    persist();
    renderHistory();
    message('الحسابات اتمسحت من الجهاز ده.');
  });
  document.getElementById('export-pdf').addEventListener('click',()=>{
    if(!saved.length) { message('احفظ حساب واحد على الأقل الأول.'); return; }
    window.print();
  });
  // A portable, versioned JSON backup is the only way to restore calculated inputs and results.
  // CSV/XLSX are reports, not a restorable application backup. Nothing is uploaded to a server.
  document.getElementById('backup-save').addEventListener('click',()=>{
    if(!saved.length) { message('احفظ حساب واحد الأول، وبعدها اعمل نسخة احتياطية.');return; }
    const payload={format:'digital-execution-calculator-free-backup',version:1,exportedAt:new Date().toISOString(),records:saved};
    const file = new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});
    download(file,'Calculator_Suite_Free_Backup.json');
    message('النسخة الاحتياطية اتحمّلت. احتفظ بيها في مكان آمن عشان تقدر ترجع حساباتك.');
  });
  const picker=document.getElementById('backup-file');
  document.getElementById('backup-restore').addEventListener('click',()=>picker.click());
  picker.addEventListener('change',async()=>{
    const file=picker.files && picker.files[0];
    if(!file) return;
    try {
      if(file.size>256000) throw Error('large');
      const backup=JSON.parse(await file.text());
      if(!backup || backup.format!=='digital-execution-calculator-free-backup' ||
        backup.version!==1 || !Array.isArray(backup.records) ||
        backup.records.length>60 || !backup.records.every(validRecord)) throw Error('invalid');
      if(!confirm('هتستبدل '+saved.length+' حساب محفوظ بـ '+backup.records.length+' حساب من النسخة الاحتياطية. موافق؟')) {
        message('تمام، مفيش حاجة اتغيرت.');
        return;
      }
      saved=backup.records.map(r=>({tool:r.tool,at:r.at,
        inputs:{...r.inputs},outputs:{...r.outputs}}));
      persist();
      renderHistory();
      if(canPersist) message('رجّعنا '+saved.length+' حساب بنجاح. الحسابات موجودة دلوقتي على الجهاز ده.');
    } catch {
      message('ملف النسخة الاحتياطية مش صحيح أو كبير. اختار ملف JSON صادر من نفس البرنامج، والحسابات الحالية محفوظة زي ما هي.');
    } finally {
      picker.value='';
    }
  });
  // Minimal standards-compliant XLSX file (ZIP + Office Open XML); no network or external library.
  function xml(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function crc32(bytes) {
    let crc = -1;
    for(const byte of bytes) {
      crc ^= byte;
      for(let i=0;i<8;i++) crc = (crc>>>1) ^ (crc&1 ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
  }
  function makeZip(parts) {
    const encoder = new TextEncoder(), locals=[], directory=[];
    let offset=0;
    for(const [name,source] of parts) {
      const fileName=encoder.encode(name), bytes=encoder.encode(source), crc=crc32(bytes);
      const local=new Uint8Array(30+fileName.length), l=new DataView(local.buffer);
      l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x0800,true);
      l.setUint32(14,crc,true);l.setUint32(18,bytes.length,true);l.setUint32(22,bytes.length,true);
      l.setUint16(26,fileName.length,true);local.set(fileName,30);
      locals.push(local,bytes);
      const central=new Uint8Array(46+fileName.length), c=new DataView(central.buffer);
      c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);
      c.setUint32(16,crc,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);
      c.setUint16(28,fileName.length,true);c.setUint32(42,offset,true);central.set(fileName,46);
      directory.push(central);
      offset+=local.length+bytes.length;
    }
    const directorySize=directory.reduce((sum,v)=>sum+v.length,0);
    const end=new Uint8Array(22), e=new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true);e.setUint16(8,parts.length,true);e.setUint16(10,parts.length,true);
    e.setUint32(12,directorySize,true);e.setUint32(16,offset,true);
    return new Blob([...locals,...directory,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function excelFile() {
    const headers=['التاريخ','الأداة','تكلفة القطعة','شحن وتغليف','مصاريف أخرى','زيادة %','تكلفة إجمالية','سعر البيع','مكسب القطعة','الهامش %','مصاريف ثابتة','سعر بيع الوحدة','تكلفة متغيرة','مساهمة الوحدة','نقطة التعادل (وحدات)','مبيعات التعادل'];
    const rows=[headers,...saved.map(r=>{
      const x=r.inputs,y=r.outputs;
      return r.tool==='pricing' ? [r.at,'تسعير',x.cost,x.shipping,x.extra,x.markup,y.total,y.price,y.profit,y.margin,'','','','','','']
        : [r.at,'نقطة التعادل','','','','','','','','',x.fixed,x.sale,x.variable,y.contribution,y.units,y.revenue];
    })];
    function cell(v,column,row) {
      if(v==='' || v===null || v===undefined)return '';
      const ref=String.fromCharCode(65+column)+row;
      if(typeof v==='number')return '<c r="'+ref+'"><v>'+v+'</v></c>';
      return '<c r="'+ref+'" t="inlineStr"'+(row===1?' s="1"':'')+'><is><t>'+xml(v)+'</t></is></c>';
    }
    const sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews>'+
      '<cols><col min="1" max="2" width="25" customWidth="1"/><col min="3" max="16" width="19" customWidth="1"/></cols><sheetData>'+
      rows.map((row,index)=>'<row r="'+(index+1)+'">'+row.map((v,c)=>cell(v,c,index+1)).join('')+'</row>').join('')+
      '</sheetData></worksheet>';
    const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const parts=[
      ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="'+ns+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="الحسابات" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml','<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF134D5B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>'],
      ['xl/worksheets/sheet1.xml',sheet]
    ];
    return makeZip(parts);
  }
  function download(blob,filename) {
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download=filename;a.hidden=true;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  document.getElementById('export-excel').addEventListener('click',()=>{
    if(!saved.length) {message('احفظ حساب واحد على الأقل الأول.');return;}
    try {download(excelFile(),'Calculator_Suite_Free_Results.xlsx');message('ملف Excel جاهز واتحمّل على جهازك.');}
    catch {message('حصلت مشكلة في ملف Excel. جرّب تاني.');}
  });
  renderHistory();
  if(!canPersist) message('الحفظ الدائم مش متاح من المتصفح ده. نزّل Excel بعد الحفظ عشان تحتفظ بحساباتك.');
  document.getElementById('pricing-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = ['cost','shipping','extra','markup'].map(key => Number(form.elements.namedItem(key).value));
    const result = document.getElementById('pricing-result');
    if (!finite(values) || values.some(v => !Number.isFinite(v))) {
      result.textContent = 'تأكد من إدخال أرقام صحيحة وغير سالبة.';
      return;
    }
    const [cost,shipping,extra,markup] = values;
    const total = cost + shipping + extra;
    const price = total * (1 + markup / 100);
    if (!Number.isFinite(price)) {result.textContent = 'القيمة كبيرة جدًا للحساب.';return;}
    const profit = price - total;
    result.textContent = 'التكلفة: ' + money(total) + '\nسعر البيع: ' + money(price) + '\nالربح المتوقع للقطعة: ' + money(profit) + '\nالهامش: ' + (price > 0 ? formatter.format(profit / price * 100) : '0') + '%';
    current.pricing={tool:'pricing',inputs:{cost,shipping,extra,markup},outputs:{total,price,profit,margin:price>0?profit/price*100:0}};
    document.getElementById('save-pricing').disabled=false;
  });
  document.getElementById('break-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = ['fixed','sale','variable'].map(key => Number(form.elements.namedItem(key).value));
    const result = document.getElementById('break-result');
    if(!finite(values) || values[1] <= 0) {
      result.textContent = 'أدخل مصاريف وتكاليف صحيحة وسعر بيع أكبر من صفر.';
      return;
    }
    const [fixed,sale,variable] = values;
    const contribution = sale - variable;
    if(contribution <= 0) {
      result.textContent = 'سعر البيع يجب أن يزيد على التكلفة المتغيرة للوحدة حتى يمكن الوصول إلى نقطة التعادل.';
      return;
    }
    const units = Math.ceil(fixed / contribution);
    const revenue = units * sale;
    if(!Number.isSafeInteger(units) || !Number.isFinite(revenue)) {result.textContent='النتيجة خارج نطاق الحساب المتاح.';return;}
    result.textContent = 'هامش المساهمة للوحدة: ' + money(contribution) + '\nنقطة التعادل: ' + formatter.format(units) + ' وحدة\nالمبيعات المطلوبة: ' + money(revenue);
    current.break={tool:'break',inputs:{fixed,sale,variable},outputs:{contribution,units,revenue}};
    document.getElementById('save-break').disabled=false;
  });
  const upgrade = document.getElementById('upgrade-link');
  upgrade.href = 'https://wa.me/201011673107?text=' + encodeURIComponent('مرحبًا، أنا أستخدم Calculator Suite Free وأريد معرفة الفرق بين Starter وProfessional وشروط الترقية.');
})();
