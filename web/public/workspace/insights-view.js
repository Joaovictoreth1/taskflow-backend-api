import { button, node } from './dom.js';
import { filterForInsight, formatInsightCount, insightRows } from './insights.js';

const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

function insightRow(metric, record, onFilter) {
  const { key, label, count, proportion } = record;
  return node('li', { class: 'insight-row' },
    node('div', { class: 'insight-legend' },
      node('span', { class: 'insight-name' }, label),
      node('span', { class: 'insight-value' }, formatInsightCount(count) + ' · ' + percent.format(proportion)),
    ),
    node('progress', {
      class: 'insight-bar bar-' + key,
      max: 1,
      value: proportion,
      'aria-label': label + ': ' + percent.format(proportion),
    }),
    count ? button('Ver ' + label.toLowerCase(), () => onFilter(filterForInsight(metric, key)), 'quiet') : null,
  );
}

function insightGroup(metric, title, rows, onFilter) {
  return node('section', { class: 'insight-group', 'aria-label': title },
    node('h3', {}, title),
    node('ul', {}, rows.map((row) => insightRow(metric, row, onFilter))),
  );
}

export function insightsView(metrics, onFilter) {
  const groups = insightRows(metrics);
  return node('div', { class: 'insights' },
    node('p', { class: 'insight-copy' }, 'Distribuição global da API. Escolha uma faixa para consultar as tarefas correspondentes.'),
    node('div', { class: 'insight-grid' },
      insightGroup('status', 'Por status', groups.status, onFilter),
      insightGroup('priority', 'Por prioridade', groups.priority, onFilter),
    ),
  );
}
