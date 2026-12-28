"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const ui=fs.readFileSync("college/admin/salary-od.js","utf8");
const page=fs.readFileSync("college/admin/index.html","utf8");
const css=fs.readFileSync("college/admin/salary-od.css","utf8");
const env={window:{addEventListener(){}},module:{exports:{}},
 esc:v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))};
vm.runInNewContext(ui,env,{filename:"salary-od.js"});
const bank=env.module.exports;
function frenchIban(suffix){
 const bban="3000600001"+"0".repeat(12)+suffix;
 let rem=0;
 for(const c of bban+"FR00"){
  const digits=/[A-Z]/.test(c)?String(c.charCodeAt(0)-55):c;
  for(const digit of digits)rem=(rem*10+Number(digit))%97;
 }
 return "FR"+String(98-rem).padStart(2,"0")+bban;
}
function draft(){
 const iban=frenchIban("1");
 return {
  payments:new Map([["a","125.20"],["b","0"]]),
  values:{payable:"125.20"},reconciliation:{reason:"",difference:null},
  bank:{
   issuer:{name:"COLLEGE PRIVE CHAMBERTIN SAS",number:"EMETTEUR-TEST",iban,bic:"CMCIFRPP",
    date:"2027-01-04",filename:"Salaires décembre 2026",label:"Salaires décembre 2026"},
   beneficiaries:new Map([
    ["a",{matricule:"101",creditorName:"SALARIE TEST",iban:frenchIban("2"),bic:"CMCIFRPP",country:"FR"}],
    ["b",{matricule:"102",creditorName:"AUTRE SALARIE",iban:"",bic:"",country:"FR"}]
   ])
  }
 };
}
const staff=[{id:"a",name:"Employé A"},{id:"b",name:"Employé B"}];
test("le bordereau expose les quatre étapes et les informations nécessaires avant export",()=>{
 const html=bank.simpleBankHtml(draft(),staff,"2026-12");
 assert.match(html,/Bordereau de virements des salaires/);
 for(const label of ["Bénéficiaires et montants","Émetteur et date d’exécution","Vérifier la concordance des montants","Valider et exporter"])
  assert.ok(html.includes(label),label);
 for(const key of ["name","iban","bic","number","date","filename","label"])
  assert.match(html,new RegExp('data-bank-key="'+key+'"'),key);
 assert.match(html,/data-bank-person="a" data-bank-key="matricule"|data-bank-key="matricule"/);
 assert.match(html,/data-bank-key="creditorName"/);
 assert.match(html,/data-bank-key="country"/);
 assert.match(html,/id="salaryPayLedger"/);
 assert.match(html,/id="salaryPayConfirm"/);
 assert.match(html,/id="salaryBankConfirm"/);
 assert.match(html,/id="salaryBankReload"/);
 assert.match(html,/id="salaryBankPrint"/);
 assert.match(html,/id="salaryBankXml"/);
 assert.match(html,/salary-bank-checklist/);
 assert.equal((html.match(/<table\b/g)||[]).length,1);
});
test("les comptes bancaires sont présentés en lecture seule et modifiés depuis la fiche salarié",()=>{
 const html=bank.simpleBankHtml(draft(),staff,"2026-12");
 assert.match(html,/Les RIB sont lus depuis « Liste salariés »/);
 assert.match(html,/salary-bank-iban/);
 assert.doesNotMatch(html,/data-bank-key="iban"[^>]+data-bank-person="a"/);
 assert.match(ui,/bankDraftEntries\(d\)/);
 assert.match(ui,/b\.matricule\|\|""/);
 assert.match(ui,/staff-bank-payroll","POST",\{ids\}/);
});
test("le rapprochement exige l'égalité stricte du compte 421, même si un écart est justifié",()=>{
 const d=draft();
 assert.equal(bank.bankProblem(d),"");
 d.values.payable="120.20";
 d.reconciliation={reason:"Justification vérifiée pour un écart de salaires",difference:-500};
 assert.match(bank.bankProblem(d),/compte 421 doit correspondre exactement/);
 assert.equal(bank.bankChecklist(d)[1].ok,false);
 d.values.payable="125.20";
 assert.equal(bank.bankProblem(d),"");
});
test("les anomalies de bénéficiaire sont visibles avant la validation",()=>{
 const d=draft();
 assert.equal(bank.bankBeneficiaryProblem(d,"a"),"");
 assert.equal(bank.bankBeneficiaryProblem(d,"b"),"");
 d.bank.beneficiaries.get("a").iban="";
 assert.match(bank.bankBeneficiaryProblem(d,"a"),/IBAN/);
 d.bank.beneficiaries.get("a").iban=frenchIban("2");
 d.payments.set("b","35.00");
 d.values.payable="160.20";
 d.bank.beneficiaries.get("b").matricule="101";
 assert.match(bank.bankBeneficiaryProblem(d,"a"),/Matricule utilisé deux fois/);
 assert.equal(bank.bankChecklist(d)[3].ok,false);
});
test("aucune confirmation bancaire automatique : deux validations humaines sont obligatoires",()=>{
 assert.match(ui,/if\(!workflowEditable\(\)\|\|!d\.payConfirmed\|\|!d\.bankConfirmed\|\|d\.bankLoading/);
 assert.match(ui,/!d\.payConfirmed\|\|!d\.bankConfirmed\|\|!workflowEditable\(\)/);
 assert.match(ui,/d\.payConfirmed=e\.target\.checked/);
 assert.match(ui,/d\.bankConfirmed=e\.target\.checked/);
 assert.doesNotMatch(ui,/d\.payConfirmed=true;d\.bankConfirmed=true;void exportSepa/);
 assert.match(ui,/void exportSepa\(d\)/);
 assert.match(ui,/reconcilePayments\(d\)\.difference!==0/);
});
test("le dossier de paie en ligne est accessible, y compris après export pour le suivi des statuts",()=>{
 assert.match(ui,/id="salaryWorkflowPanel/);
 assert.match(ui,/activeView==="pay"\)workflowWire\(\)/);
 assert.match(ui,/if\(!input\.closest\("#salaryWorkflowPanel"\)\)input\.disabled=true/);
 assert.match(ui,/id="salaryWorkflowSave"/);
 assert.match(ui,/id="salaryWorkflowSubmit"/);
 assert.match(ui,/id="salaryWorkflowPaid"/);
 assert.match(ui,/id="salaryWorkflowReopen"/);
 assert.match(ui,/workflowStatus\("exported"/);
 assert.match(ui,/workflowSave\(d,true\)/);
});
test("la mise en page et les nouveaux scripts sont réellement chargés en administration",()=>{
 assert.match(page,/salary-od\.js\?v=20261228-bordereau1/);
 assert.match(page,/salary-od\.css\?v=20261228-net-euros1/);
 assert.match(css,/salary-bank-totals/);
 assert.match(css,/salary-bank-checklist/);
 assert.match(css,/salary-bank-export-actions/);
 assert.match(ui,/Imprimer \/ enregistrer le bordereau en PDF/);
});
test("les chaînes non fiables de bénéficiaires sont échappées dans la prévisualisation",()=>{
 const html=bank.simpleBankHtml(draft(),[{id:"a",name:"<script>alert(1)</script>"},staff[1]],"2026-12");
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/&lt;script&gt;/);
});
