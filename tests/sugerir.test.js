// Testes do gerador de sugestões (site/sugerir.js). Rodar: node --test tests/
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = { module: {}, console };
vm.createContext(ctx);
const site = (f) => fs.readFileSync(path.join(__dirname, '..', 'site', f), 'utf8');
vm.runInContext(`${site('comum.js').replace("document.addEventListener('DOMContentLoaded', configurarTema);", '')}
${site('sugerir.js')}
this.api = { gerarSugestoes, aulasDosTurnos, reservaParaSugestao };`, ctx);
const { gerarSugestoes, aulasDosTurnos, reservaParaSugestao } = ctx.api;

const turma = (turma, horario, aulas, vagas = 40) => ({ turma, horario, aulas, vagas, ocupadas: 0 });
const comp = (codigo, tipo, semestre, turmas, extra = {}) => ({ codigo, nome: codigo, ch: 60, tipo, semestre, turmas, requisitos_ok: false, ...extra });

function rodar(componentes, op = {}) {
  const comps = Object.fromEntries(componentes.map((c) => [c.codigo, c]));
  return gerarSugestoes({ componentes, semestre: 2, feitas: new Set(), comps, escolhidas: {},
    permitidas: aulasDosTurnos(['2M', '4M']), temPerfil: true, ...op });
}

test('só usa turmas dentro dos turnos e sem choque com a grade', () => {
  const r = rodar([
    comp('AAA0001', 'obrigatoria', 2, [turma('01', '24M12', ['2M1', '2M2', '4M1', '4M2'])]),
    comp('AAA0002', 'obrigatoria', 2, [turma('01', '24T12', ['2T1', '2T2', '4T1', '4T2'])]),
    comp('AAA0003', 'optativa', null, [turma('01', '24M12', ['2M1', '2M2', '4M1', '4M2']), turma('02', '24M34', ['2M3', '2M4', '4M3', '4M4'])]),
  ]);
  const [s] = r.sugestoes;
  assert.strictEqual(s.itens.map((x) => `${x.c.codigo}/${x.turma.turma}`).join(), 'AAA0001/01,AAA0003/02');
});

test('pula o que já foi feito, obrigatórias adiantadas e quem não tem pré-requisito', () => {
  const t = () => [turma('01', '2M12', ['2M1', '2M2'])];
  const r = rodar([
    comp('AAA0001', 'obrigatoria', 1, t()),
    comp('AAA0002', 'obrigatoria', 5, t()),
    comp('AAA0003', 'optativa', null, t(), { requisitos_ok: true, pre: 'AAA0009' }),
    comp('AAA0004', 'optativa', null, [turma('01', '4M12', ['4M1', '4M2'])], { requisitos_ok: true, pre: 'AAA0001' }),
  ], { feitas: new Set(['AAA0001']) });
  const codigos = new Set(r.sugestoes.flatMap((s) => s.itens.map((x) => x.c.codigo)));
  assert.strictEqual([...codigos].join(), 'AAA0004');
  assert.strictEqual(r.semRequisitos, false);
});

test('respeita o máximo e não repete a mesma combinação', () => {
  const comps = [1, 2, 3, 4, 5].map((i) => comp(`AAA000${i}`, 'optativa', null, [turma('01', `2M${i}`, [`2M${i}`])]));
  const r = rodar(comps, { maximo: 2 });
  assert.ok(r.sugestoes.length > 1);
  const chaves = r.sugestoes.map((s) => s.itens.map((x) => x.c.codigo).join());
  assert.strictEqual(new Set(chaves).size, chaves.length);
  assert.ok(r.sugestoes.every((s) => s.itens.length <= 2));
});

test('prefere turma reservada para o seu curso e evita a reservada para outros', () => {
  const curso = { id: 10, nome: 'CIÊNCIA DA COMPUTAÇÃO' };
  const outros = { ...turma('01', '2M12', ['2M1', '2M2'], 30), reservas: [{ curso: 99, nome: 'MATEMÁTICA', vagas: 30 }] };
  const meu = { ...turma('02', '4M12', ['4M1', '4M2'], 30), reservas: [{ curso: null, nome: 'Ciencia da Computacao', vagas: 10 }] };
  const livre = turma('03', '2M34', ['2M3', '2M4']);
  assert.strictEqual(reservaParaSugestao(outros, curso), 'outros');
  assert.strictEqual(reservaParaSugestao(meu, curso), 'meu');
  assert.strictEqual(reservaParaSugestao({ ...livre, reservas: [{ curso: 99, nome: 'X', vagas: 5 }] }, curso), 'parcial');
  assert.strictEqual(reservaParaSugestao(livre, curso), null);
  const r = rodar([comp('AAA0001', 'obrigatoria', 2, [outros, livre, meu])], { curso, maximo: 1 });
  assert.strictEqual(r.sugestoes[0].itens[0].turma.turma, '02');
  const r2 = rodar([comp('AAA0001', 'obrigatoria', 2, [outros, livre])], { curso, maximo: 1 });
  assert.strictEqual(r2.sugestoes[0].itens[0].turma.turma, '03');
});
