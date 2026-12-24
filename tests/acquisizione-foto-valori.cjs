const assert=require('node:assert/strict');
const {pressure,spirometry}=require('../acquisizione-foto-valori.js');
assert.deepEqual(pressure('SYS 120\\nDIA 80\\nPUL 65'),{sistolica:120,diastolica:80,frequenza:65});
assert.deepEqual(pressure('120/80 mmHg'),{sistolica:120,diastolica:80,frequenza:null});
assert.deepEqual(pressure('SYS 999 DIA 80'),{sistolica:null,diastolica:80,frequenza:null});
assert.equal(spirometry('FVC 3,50 95%').fvc,3.5);
assert.equal(spirometry('FEV1 2,80 91%').fev1_percentuale,91);
console.log('OCR parsing smoke tests passed');
