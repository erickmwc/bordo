/**
 * O que a visão geral de um guia precisa ter para as telas do app abrirem. Lista sem conteúdo fica
 * vazia (`[]`): o app esconde a aba. Devolve os problemas em português; vazio = tudo certo.
 */
const LISTAS = ['monthlyCalendar', 'regions', 'localFoodAndCulture'];
const LISTAS_DO_MES = ['highlights', 'warnings', 'events'];

export function conferirVisaoGeral(overview) {
  if (!overview) return ['sem visão geral'];
  const problemas = [];
  for (const campo of LISTAS) {
    if (!Array.isArray(overview[campo])) problemas.push(`"${campo}" precisa ser uma lista`);
  }
  for (const campo of ['currency', 'practicalInfo']) {
    if (!overview[campo]) problemas.push(`falta "${campo}"`);
  }
  for (const campo of ['languages', 'plugTypes']) {
    if (overview.practicalInfo && !Array.isArray(overview.practicalInfo[campo])) {
      problemas.push(`"practicalInfo.${campo}" precisa ser uma lista`);
    }
  }
  for (const mes of Array.isArray(overview.monthlyCalendar) ? overview.monthlyCalendar : []) {
    const faltam = [
      ...LISTAS_DO_MES.filter((campo) => !Array.isArray(mes[campo])),
      ...['crowdLevel', 'priceLevel'].filter((campo) => !mes[campo]),
      ...(Number.isFinite(mes.overallScore) ? [] : ['overallScore']),
      ...(Number.isFinite(mes.avgTempC?.min) && Number.isFinite(mes.avgTempC?.max)
        ? []
        : ['avgTempC']),
    ];
    if (faltam.length > 0) problemas.push(`mês ${mes.month}: falta ${faltam.join(', ')}`);
  }
  return problemas;
}
