"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const parser=require("../college/admin/payslip-net-parser.js");
const importer=fs.readFileSync("college/admin/payslip-import.js","utf8");
const html=fs.readFileSync("college/admin/index.html","utf8");
const css=fs.readFileSync("college/admin/salary-od.css","utf8");
const staff=[{id:"a",name:"MARTIN Alice"},{id:"b",name:"DUPONT Béatrice"}];
function pdf(lines,employee="MARTIN Alice"){
 return parser.inspectPayslip([
  "BULLETIN DE PAIE",
  "Période du 01/12/2026 au 31/12/2026",
  "Salarié : "+employee,
  "Salaire brut 2 900,00",
  "Montant net social 2 150,00",
  "Net à payer avant impôt sur le revenu 2 100,00",
  "Prélèvement à la source 125,00",
  ...lines
 ],staff,"2026-12");
}
test("Le net à payer EN EUROS est identifié et sélectionné, pas le net avant impôt",()=>{
 const r=pdf(["NET À PAYER EN EUROS 1 975,00"]);
 assert.equal(r.ready,true);
 assert.equal(r.netConfidence,"euros");
 assert.equal(r.amountCents,197500);
 assert.ok(r.amountCandidates.every(c=>c.cents!==210000));
 assert.equal(r.amountCandidates.length,1);
});
test("Le net après impôt est accepté même s'il est inférieur au net avant impôt",()=>{
 const r=pdf(["NET A PAYER APRES IMPOT 1 975,00"]);
 assert.equal(r.ready,true);
 assert.equal(r.netConfidence,"after-tax");
 assert.equal(r.amountCents,197500);
 assert.ok(r.amountCandidates.every(c=>c.cents!==210000));
});
test("La ligne avant impôt n'est jamais proposée comme un choix",()=>{
 const r=pdf([]);
 assert.equal(r.ready,false);
 assert.equal(r.amountCents,null);
 assert.equal(r.amountCandidates.length,0);
 assert.match(r.reasons.join(" "),/introuvable/);
});
test("Les montants finaux contradictoires sont bloqués, même avec deux intitulés nets",()=>{
 const r=pdf(["NET À PAYER EN EUROS 1 975,00","NET À PAYER APRÈS IMPÔT 1 920,00"]);
 assert.equal(r.ready,false);
 assert.equal(r.amountCents,null);
 assert.match(r.reasons.join(" "),/différents/);
});
test("Une ligne nette avec deux valeurs reste en vérification manuelle",()=>{
 const r=pdf(["NET À PAYER EN EUROS 1 975,00 1 920,00"]);
 assert.equal(r.ready,false);
 assert.equal(r.amountCents,null);
});
test("Le bouton valide tous les nets reconnus en une seule fois après le tableau",()=>{
 assert.match(importer,/id="salaryPayslipApplyAll"/);
 assert.match(importer,/Valider tous les montants/);
 assert.ok(importer.indexOf('id="salaryPayslipApplyAll"')>importer.indexOf('id="salaryPayslipRows"'));
 assert.match(importer,/\["after-tax","euros","paid"\]\.includes\(row\.netConfidence\)/);
 assert.match(importer,/eligible\.map\(row=>\(\{staffId:row\.staffId,amountCents:row\.amountCents\}\)\),false/);
 assert.match(importer,/new Set\(ids\)\.size/);
 assert.match(importer,/row\.employeeSource==="document"&&row\.periodSource==="document"/);
 assert.match(importer,/Aucun fichier XML ni virement bancaire n’est généré/);
 assert.doesNotMatch(importer,/createWorkbookCreditTransfer/);
});
test("Les options manuelles excluent tout montant non identifié comme net final",()=>{
 assert.match(importer,/amountCandidates\|\|\[\]\)\]\.filter\(x=>x\.priority>0\)/);
 assert.match(importer,/Choisir le net après impôt/);
 assert.match(importer,/state\.opts\.apply\(\[payload\],true\)/);
});
test("Le nouveau script est publié avec version distincte pour éviter l'ancien cache",()=>{
 assert.match(html,/payslip-net-parser\.js\?v=20261228-net-euros1/);
 assert.match(html,/payslip-import\.js\?v=20261228-net-euros1/);
 assert.match(css,/salary-payslip-bulk-footer/);
});
