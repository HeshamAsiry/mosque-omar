import fs from 'node:fs';

const mainPath = 'src/main.jsx';
let s = fs.readFileSync(mainPath, 'utf8');

function mustReplace(source, before, after, label) {
  if (!source.includes(before)) throw new Error('Missing source fragment: ' + label);
  return source.replace(before, after);
}

s = mustReplace(
  s,
  "const caseAmount=(c,r)=>{if(!c)return 0;if(c.case_type==='aid')return Number(r.find(x=>x.case_type==='aid')?.amount||0);const n=eligibleKids(c).length;return Number(r.find(x=>x.case_type==='orphan_sponsorship'&&Number(x.child_count)===n)?.amount||0)};",
  "const aidCategoryLabel=c=>c?.aid_category==='special'?'مساعدة خاصة':'مساعدات عادية';\nconst caseAmount=(c,r)=>{if(!c)return 0;if(c.case_type==='aid'){const category=c.aid_category||'regular';return Number(r.find(x=>x.case_type==='aid'&&(x.aid_category||'regular')===category&&(x.child_count==null||Number(x.child_count)===0))?.amount||0)}const n=eligibleKids(c).length;return Number(r.find(x=>x.case_type==='orphan_sponsorship'&&Number(x.child_count)===n)?.amount||0)};",
  'category-aware amount lookup'
);

s = s.replaceAll("c.case_type==='aid'?'مساعدات':'كفالة أيتام'", "c.case_type==='aid'?aidCategoryLabel(c):'كفالة أيتام'");

s = mustReplace(
  s,
  "useState({mother_name:'',phone:'',address:'',case_type:'',notes:'',status:'active'})",
  "useState({mother_name:'',phone:'',address:'',case_type:'',aid_category:'regular',notes:'',status:'active'})",
  'add-case category state'
);
s = mustReplace(
  s,
  "<option value=\"orphan_sponsorship\">كفالة أيتام</option></select></label><label>مكان الحالة عند الحفظ *",
  "<option value=\"orphan_sponsorship\">كفالة أيتام</option></select></label>{f.case_type==='aid'&&<label className=\"aid-category-field\">مسار المساعدة *<select required value={f.aid_category}onChange={e=>setF({...f,aid_category:e.target.value})}><option value=\"regular\">مساعدات عادية</option><option value=\"special\">مساعدة خاصة</option></select></label>}<label>مكان الحالة عند الحفظ *",
  'add-case category selector'
);
s = mustReplace(
  s,
  "if(!/^\\d{11}$/.test(f.phone)){setError('رقم الهاتف يجب أن يتكون من 11 رقمًا بالضبط.');return}if(f.case_type==='orphan_sponsorship'&&kids.length===0)",
  "if(!/^\\d{11}$/.test(f.phone)){setError('رقم الهاتف يجب أن يتكون من 11 رقمًا بالضبط.');return}if(f.case_type==='aid'&&!amounts.some(x=>x.case_type==='aid'&&(x.aid_category||'regular')===f.aid_category&&(x.child_count==null||Number(x.child_count)===0))){setError(f.aid_category==='special'?'يجب ضبط مبلغ المساعدة الخاصة من صفحة المبالغ أولًا.':'لم يتم ضبط مبلغ المساعدات العادية في إعدادات المبالغ.');return}if(f.case_type==='orphan_sponsorship'&&kids.length===0)",
  'add-case amount validation'
);
s = mustReplace(
  s,
  "await audit('create','case',data.id,{status:f.status,case_type:f.case_type});",
  "await audit('create','case',data.id,{status:f.status,case_type:f.case_type,aid_category:f.case_type==='aid'?f.aid_category:'regular'});",
  'add-case audit metadata'
);
s = mustReplace(
  s,
  "{f.case_type==='aid'&&<div className=\"amount-preview\">المبلغ الشهري للمساعدة: <b>{money(preview)}</b></div>}",
  "{f.case_type==='aid'&&<div className=\"amount-preview\">{f.aid_category==='special'?'المبلغ الشهري للمساعدة الخاصة':'المبلغ الشهري للمساعدات العادية'}: <b>{money(preview)}</b></div>}",
  'add-case amount preview'
);

s = mustReplace(
  s,
  "notes:c.notes||'',status:c.status}),[kids",
  "notes:c.notes||'',status:c.status,aid_category:c.aid_category||'regular'}),[kids",
  'family category state'
);
s = mustReplace(
  s,
  "notes:f.notes||null,status:f.status,updated_at:new Date().toISOString()",
  "notes:f.notes||null,status:f.status,aid_category:c.case_type==='aid'&&!converting?f.aid_category:'regular',updated_at:new Date().toISOString()",
  'family category save'
);
s = mustReplace(
  s,
  "<option value=\"inactive\">غير نشطة</option></select></label><label className=\"wide\">الملاحظات",
  "<option value=\"inactive\">غير نشطة</option></select></label>{c.case_type==='aid'&&!converting&&<label className=\"aid-category-field\">مسار المساعدة<select value={f.aid_category}onChange={e=>setF({...f,aid_category:e.target.value})}><option value=\"regular\">مساعدات عادية</option><option value=\"special\">مساعدة خاصة</option></select></label>}<label className=\"wide\">الملاحظات",
  'family category selector'
);
s = mustReplace(
  s,
  "status:f.status,case_type:converting?'orphan_sponsorship':c.case_type});",
  "status:f.status,case_type:converting?'orphan_sponsorship':c.case_type,aid_category:c.case_type==='aid'&&!converting?f.aid_category:'regular'});",
  'family audit metadata'
);

s = mustReplace(
  s,
  "[type,setType]=useState('orphan_sponsorship'),[count,setCount]",
  "[type,setType]=useState('orphan_sponsorship'),[aidCategory,setAidCategory]=useState('special'),[count,setCount]",
  'amounts aid category state'
);
s = mustReplace(
  s,
  "child_count:type==='aid'?0:Number(count),amount:Number(value),is_active:true",
  "child_count:type==='aid'?null:Number(count),aid_category:type==='aid'?aidCategory:'regular',amount:Number(value),is_active:true",
  'amount rule category insert'
);
s = mustReplace(
  s,
  "<option value=\"orphan_sponsorship\">كفالة أيتام</option></select>{type==='orphan_sponsorship'&&",
  "<option value=\"orphan_sponsorship\">كفالة أيتام</option></select>{type==='aid'&&<select value={aidCategory}onChange={e=>setAidCategory(e.target.value)}><option value=\"regular\">مساعدات عادية</option><option value=\"special\">مساعدة خاصة</option></select>}{type==='orphan_sponsorship'&&",
  'amount settings category selector'
);
s = s.replaceAll("r.case_type==='aid'?'مساعدات':", "r.case_type==='aid'?(r.aid_category==='special'?'مساعدة خاصة':'مساعدات عادية'):");
s = mustReplace(
  s,
  "async function removeRule(r){if(deleting)return;",
  "async function removeRule(r){if(deleting)return;const{data:linked,error:lookupError}=await supabase.from('cases').select('id').eq('case_type',r.case_type).eq(r.case_type==='aid'?'aid_category':'case_type',r.case_type==='aid'?(r.aid_category||'regular'):'orphan_sponsorship').in('status',['active','waiting']).limit(1);if(lookupError){alert(lookupError.message);return}if(linked?.length){alert('لا يمكن حذف قاعدة مبلغ مرتبطة بحالة نشطة أو في قائمة الانتظار. عدّل المبلغ بدل حذف القاعدة.');return}",
  'protect linked amount rule'
);

// Monthly payments: display category and avoid showing zero placeholders as real monthly amounts.
const mpStart = s.indexOf('function MonthlyPayments({cases,amounts}){');
const mpEnd = s.indexOf('\nfunction PaymentHistory', mpStart);
if (mpStart < 0 || mpEnd < 0) throw new Error('MonthlyPayments function boundary not found');
let mp = s.slice(mpStart, mpEnd);
mp = mustReplace(
  mp,
  "const baseFor=c=>Number(rowFor(c.id)?.base_amount??rowFor(c.id)?.amount??caseAmount(c,amounts));",
  "const baseFor=c=>{const saved=Number(rowFor(c.id)?.base_amount??rowFor(c.id)?.amount??0);return saved>0?saved:caseAmount(c,amounts)};",
  'monthly payment base fallback'
);
mp = mustReplace(
  mp,
  "const totalFor=c=>Number(rowFor(c.id)?.total_amount??(baseFor(c)+extraFor(c)));",
  "const totalFor=c=>{const saved=Number(rowFor(c.id)?.total_amount??0);return saved>0?saved:baseFor(c)+extraFor(c)};",
  'monthly payment total fallback'
);
mp = mp.replaceAll("c.case_type==='aid'?'مساعدات':'كفالة أيتام'", "c.case_type==='aid'?aidCategoryLabel(c):'كفالة أيتام'");
s = s.slice(0, mpStart) + mp + s.slice(mpEnd);

const reportStart = s.indexOf('function Reports({cases,amounts}){');
const reportEnd = s.indexOf('\nfunction AddCase', reportStart);
if (reportStart < 0 || reportEnd < 0) throw new Error('Reports function boundary not found');
let report = s.slice(reportStart, reportEnd);
report = mustReplace(
  report,
  "({no:i+1,name:c.mother_name,amount:caseAmount(c,amounts)})",
  "({no:i+1,name:c.mother_name,category:aidCategoryLabel(c),amount:caseAmount(c,amounts)})",
  'aid report category data'
);
report = mustReplace(
  report,
  '<th className="serial">م</th><th className="name">الاسم</th><th className="amount">ج</th>',
  '<th className="serial">م</th><th className="name">الاسم</th><th className="category">الفئة</th><th className="amount">ج</th>',
  'aid statement category header'
);
report = mustReplace(
  report,
  '<td>{r.no}</td><td className="name">{r.name}</td><td>{money(r.amount)}</td><td></td><td></td>',
  '<td>{r.no}</td><td className="name">{r.name}</td><td>{r.category}</td><td>{money(r.amount)}</td><td></td><td></td>',
  'aid statement category cell'
);
report = report.replace(
  '.print-table .serial{width:5%}.print-table .name{width:31%',
  '.print-table .serial{width:5%}.print-table .name{width:25%}.print-table .category{width:14%'
);
report = mustReplace(
  report,
  '<table className="print-table"><thead><tr><th className="serial">م</th><th className="name">الاسم</th><th className="category">الفئة</th><th className="amount">ج</th><th className="extra">+</th><th className="signature-cell">التوقيع</th></tr></thead>',
  '<table className="print-table aid-statement"><colgroup><col style={{width:"5%"}}/><col style={{width:"28%"}}/><col style={{width:"14%"}}/><col style={{width:"10%"}}/><col style={{width:"6%"}}/><col style={{width:"37%"}}/></colgroup><thead><tr><th className="serial-cell">م</th><th className="name-cell">الاسم</th><th className="category-cell">الفئة</th><th className="amount-cell">ج</th><th className="extra-cell">+</th><th className="signature-cell">التوقيع</th></tr></thead>',
  'fixed aid statement column layout'
);
report = mustReplace(
  report,
  '<td>{r.no}</td><td className="name">{r.name}</td><td>{r.category}</td><td>{money(r.amount)}</td><td></td><td></td>',
  '<td className="serial-cell">{r.no}</td><td className="name-cell">{r.name}</td><td className="category-cell">{r.category}</td><td className="amount-cell">{money(r.amount)}</td><td className="extra-cell"></td><td className="signature-cell"></td>',
  'fixed aid statement body cells'
);
report = mustReplace(
  report,
  '@page{size:A4 portrait;margin:10mm}',
  '.print-table.aid-statement{width:100%!important;max-width:100%!important;table-layout:fixed!important}.print-table.aid-statement th,.print-table.aid-statement td{box-sizing:border-box!important;min-width:0!important;padding:4px 3px!important;white-space:normal!important}.print-table.aid-statement .serial-cell{width:5%!important;max-width:5%!important}.print-table.aid-statement .name-cell{width:28%!important;max-width:28%!important}.print-table.aid-statement .category-cell{width:14%!important;max-width:14%!important}.print-table.aid-statement .amount-cell{width:10%!important;max-width:10%!important}.print-table.aid-statement .extra-cell{width:6%!important;min-width:6%!important;max-width:6%!important;white-space:nowrap!important}.print-table.aid-statement .signature-cell{width:37%!important;min-width:37%!important;max-width:37%!important;white-space:nowrap!important}@page{size:A4 portrait;margin:10mm}',
  'fixed aid statement print css'
);
s = s.slice(0, reportStart) + report + s.slice(reportEnd);


const familyStart = s.indexOf('function Family(');
const familyEnd = s.indexOf('\nfunction Amounts', familyStart);
if (familyStart < 0 || familyEnd < 0) throw new Error('Family component boundaries not found');
let family = s.slice(familyStart, familyEnd);
family = mustReplace(
  family,
  "setBusy(true);const{error}=await supabase.from('cases').update({mother_name:f.mother_name.trim()",
  "setBusy(true);const categoryChanged=c.case_type==='aid'&&!converting&&(f.aid_category||'regular')!==(c.aid_category||'regular');const{error}=await supabase.from('cases').update({mother_name:f.mother_name.trim()",
  'family category change detection'
);
const familyUpdate = family.indexOf("const{error}=await supabase.from('cases').update");
const familyUpdateError = family.indexOf("if(error){alert(error.message);setBusy(false);return}", familyUpdate);
if (familyUpdate < 0 || familyUpdateError < 0) throw new Error('Family update result boundary not found');
const afterFamilyError = familyUpdateError + "if(error){alert(error.message);setBusy(false);return}".length;
const syncBlock = "if(categoryChanged&&c.status==='active'){const rule=amounts.find(x=>x.case_type==='aid'&&(x.aid_category||'regular')===f.aid_category&&(x.child_count==null||Number(x.child_count)===0));const{data:monthRow,error:monthError}=await supabase.from('monthly_payments').select('id,paid,extra_amount').eq('case_id',c.id).eq('month',monthKey(new Date())).maybeSingle();if(monthError){alert('تم تعديل مسار الحالة، لكن تعذر قراءة مستحق الشهر الحالي: '+monthError.message)}else if(monthRow&&!monthRow.paid){const base=Number(rule?.amount||0),extra=Number(monthRow.extra_amount||0);const{error:paymentError}=await supabase.from('monthly_payments').update({base_amount:base,total_amount:base+extra,amount:base+extra,updated_at:new Date().toISOString()}).eq('id',monthRow.id);if(paymentError)alert('تم تعديل مسار الحالة، لكن تعذر تحديث مبلغ الشهر الحالي: '+paymentError.message)}}";
family = family.slice(0, afterFamilyError) + syncBlock + family.slice(afterFamilyError);
s = s.slice(0, familyStart) + family + s.slice(familyEnd);
const cssPath = 'src/styles.css';
let css = fs.readFileSync(cssPath, 'utf8');
if (!css.includes('Special aid path selector')) {
  css += '\n/* Special aid path selector */\n.aid-category-field{display:flex;flex-direction:column;gap:7px}.aid-category-field select{width:100%}.aid-rule-warning{color:#9a5b16;font-size:12px;font-weight:700}@media print{.print-table .category{white-space:nowrap}}\n';
}
fs.writeFileSync(mainPath, s);
fs.writeFileSync(cssPath, css);
console.log('Special aid path UI, amount controls, monthly payments, and unified aid report integrated.');
