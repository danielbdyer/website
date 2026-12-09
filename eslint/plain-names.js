// A function or type is named for what it does or what it is: a verb
// phrase (`applyEdit`, `parseDocument`) or a domain noun (`dayBlocks`,
// `Goal`). A name that is a past participle (`said`, `heard`, `kept`,
// `welcomed`, `placedAfter`, `Shown`) narrates instead of naming, and a
// reader has to translate it back into the domain. AGENTS.md directive 19.

const IRREGULAR = [
  'begun',
  'bound',
  'brought',
  'built',
  'caught',
  'chosen',
  'done',
  'drawn',
  'driven',
  'felt',
  'found',
  'given',
  'gone',
  'grown',
  'heard',
  'held',
  'hidden',
  'kept',
  'known',
  'led',
  'left',
  'lost',
  'made',
  'meant',
  'met',
  'said',
  'seen',
  'sent',
  'shown',
  'sought',
  'spent',
  'spoken',
  'stood',
  'taken',
  'taught',
  'thought',
  'told',
  'understood',
  'won',
  'written',
];

// Words that end in "ed" and are not past participles.
const NOT_PARTICIPLES = new Set([
  'bed',
  'bleed',
  'breed',
  'embed',
  'exceed',
  'feed',
  'need',
  'proceed',
  'red',
  'seed',
  'shed',
  'speed',
  'succeed',
]);

// Only a name that is a participle and nothing else: `placed` and `Shown`,
// not `placedAt` or `ResolvedTarget`, where the participle describes a noun.
const isParticiple = (name) => {
  if (!/^[A-Za-z][a-z]+$/.test(name)) return false;
  const word = name.toLowerCase().replace(/^un(?=[a-z]{3})/, '');
  if (NOT_PARTICIPLES.has(word)) return false;
  return /^[a-z]{2,}ed$/.test(word) || IRREGULAR.includes(word);
};

const MESSAGE =
  '`{{name}}` is a past participle. Name a function for what it does or returns (a verb phrase or a domain noun) and a type for what it is. See AGENTS.md directive 19.';

const plainNames = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallow functions and types named as past participles.' },
    schema: [],
    messages: { participle: MESSAGE },
  },
  create(context) {
    const check = (id) => {
      if (id?.type === 'Identifier' && isParticiple(id.name)) {
        context.report({ node: id, messageId: 'participle', data: { name: id.name } });
      }
    };
    const isFunction = (node) =>
      node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';
    return {
      FunctionDeclaration: (node) => check(node.id),
      VariableDeclarator: (node) => {
        if (isFunction(node.init)) check(node.id);
      },
      MethodDefinition: (node) => check(node.key),
      TSTypeAliasDeclaration: (node) => check(node.id),
      TSInterfaceDeclaration: (node) => check(node.id),
    };
  },
};

export default { rules: { 'plain-names': plainNames } };
