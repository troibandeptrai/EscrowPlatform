'use strict';
const samples = Object.freeze([
  ['F01','ROOM-A','SELLER-A','SAMPLE-A',1,true],
  ['F02','ROOM-B','SELLER-B','SAMPLE-B',2,true],
  ['F03','ROOM-C','SELLER-C','SAMPLE-C',1,false],
].map(row => Object.freeze(row)));

function verify(rows) {
  if (rows.length !== samples.length || samples.some((sample,i) => {
    const r = rows[i];
    return !r || [r.id,r.room,r.seller,r.label,r.revision,r.both_agreed]
      .some((value,j) => value !== sample[j]);
  })) throw new Error('Invalid demo fixtures');
}

function state(file, history) {
  if (!file.both_agreed) return 'BLOCKED';
  return ['NEW','IN_REVIEW',history[1]?.action === 'MATCH' ? 'CHECKED' : 'FLAGGED'][history.length];
}
module.exports = {samples, verify, state};
