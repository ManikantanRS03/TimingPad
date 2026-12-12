{ signal: [
  { name: 'A', wave: '01..0..',  node: '.a..e..' },
  { name: 'B', wave: '0.1..0.',  node: '..b..d.', phase:0.5 },
  { name: 'C', wave: '0..1..0',  node: '...c..f' },
  { name: 'D', wave: '0..1..0',  node: '...g..h' },
  { name: 'E', wave: '0..1..0',  node: '...i..j' },
  { name: 'F', wave: '0..1..0',  node: '...k..l' }
  ],
  edge: [
    'a|b edge 1', 'b-|-c edge 2', 'c-|->e edge 3', 'e-|>f edge 4',
    'f|->g edge 5', 'g-|>h edge 6', 'h-|-i edge 7', 'i|->j edge 8',
    'j->k edge 9', 'k<->l edge 10'
  ]
}
