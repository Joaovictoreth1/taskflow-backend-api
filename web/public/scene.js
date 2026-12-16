const decks = [
  { name: 'done', title: 'Concluída', icon: '✓', nodes: ['origin', 'passage', 'finish'] },
  { name: 'progress', title: 'Em andamento', icon: '◒', nodes: ['origin', 'passage'] },
  { name: 'todo', title: 'A fazer', icon: '◇', nodes: ['origin'] },
];

function element(name, className, value) {
  const node = document.createElement(name);
  node.className = className;
  if (value) node.textContent = value;
  return node;
}

function layer(deck) {
  const deckNode = element('div', 'deck deck-' + deck.name);
  const surface = element('div', 'deck-surface');
  const chip = element('span', 'deck-icon', deck.icon);
  const trace = element('div', 'deck-trace');
  for (const point of deck.nodes) trace.append(element('span', 'deck-node node-' + point));
  surface.append(chip, trace, element('span', 'deck-label', deck.title));
  deckNode.append(surface, element('div', 'deck-edge'), element('div', 'deck-edge deck-edge-side'));
  return deckNode;
}

export function mountScene(host) {
  if (!CSS.supports('transform-style', 'preserve-3d')) return;
  const root = element('div', 'scene-live');
  const field = element('div', 'scene-field');
  const assembly = element('div', 'scene-assembly');
  field.append(element('div', 'scene-orbit'), element('div', 'scene-orbit inner-orbit'));
  assembly.append(...decks.map(layer));
  root.append(field, assembly);
  host.append(root);
  host.classList.add('has-scene');
}
