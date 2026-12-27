// The demo folder: a best man's speech that three people have "helped" with, and an invoice.
// All of it is made up. tools/make-demo.mjs turns it into Word files.
//
// The wedding is on Saturday 23 May 2026. What each copy is there to show:
//   ..._FINAL_REAL_USE_THIS   the newest, with the loudest name, and wrong: Tom opened an old copy on his phone
//   Document1 (3)             the real final
//   ..._final                 Nadia opened it, added two paragraphs and saved it under the same name. Then Tom,
//                             who still had it open, saved his own on top. Hers is in no file any more
//   Amsterdam                 was cut on purpose by Dan's mum, so it must stay cut
//
// The guests on the show can only answer in sentences from here, so several of these are written to be answers.

const add = (after, text) => ({ add: text, after });
const change = (start, text) => ({ change: start, text });
const cut = (start) => ({ cut: start });

/**
 * `from` is the copy it grew out of. Edits name a paragraph by how it starts. Times are UTC.
 * `version` is for one that was saved over: it had the same file name as another, so `from` and `days` call it by this.
 */
export const copies = [
  {
    file: 'Best man speech.docx', by: 'Tom', saved: '2026-05-03T20:14:00Z', saves: 4, minutes: 38,
    text: [
      "Good evening everyone. For those who don't know me, my name is Tom.",
      'The dictionary defines marriage as the legally recognised union of two people.',
      'I have known Dan for nineteen years.',
      'We met on the first day of school, when he ate my sandwich and blamed a seagull.',
      'Some of you have asked about Amsterdam. The swan was fine, and the police were very understading.',
      'TODO: say something nice about Priya.',
      'Please raise your glasses to Priya and Dan.',
    ],
  },
  {
    file: 'Best man speech v2.docx', from: 'Best man speech.docx', by: 'Tom', saved: '2026-05-10T22:40:00Z', saves: 11, minutes: 96,
    edits: [
      cut('The dictionary'),
      change('I have known', 'I have known Dan for nineteen years. Nobody else would take him.'),
      change('We met', 'We met on the first day of school, when he ate my sandwich and blamed a seagull. We were in Leicester. We had the same coat and the same nits. Nobody could tell us apart.'),
      add('We met', 'Dan is loyal, he is kind, and he has never once been on time.'),
      add('Dan is loyal', 'I lived with him for four years. I was never consulted about the ferret.'),
      cut('TODO'),
      add('Some of you', 'Then he met Priya, and everything changed. He bought a second towel.'),
    ],
  },
  {
    file: 'Best man speech_final.docx', from: 'Best man speech v2.docx', by: 'Tom', saved: '2026-05-17T23:52:00Z', saves: 19, minutes: 171,
    edits: [
      change('Good evening', "Good evening. For anyone I haven't met, I'm Tom. I'm the best man, and it says so on the invitation. I have been told to keep this short."),
      add('Then he met', 'Priya is clever, she is funny, and she is far too good for him. We have all said it. He says it most.'),
      add('Priya is clever', 'On their third date he told her he could cook. She ate it anyway. That was when I knew.'),
      add('On their third', 'So here is my advice, from a man who has never been married. Say sorry first. Find out why later.'),
    ],
  },
  {
    file: 'Best man speech_final.docx', version: "Nadia's final", from: 'Best man speech_final.docx', by: 'Nadia', saved: '2026-05-18T18:05:00Z', saves: 21, minutes: 188,
    edits: [
      add('On their third', "Dan, your dad would have loved today. He'd have cried before anyone else and blamed the hay fever."),
      add('Dan, your dad', "I didn't tell anyone I'd put this in. Priya, he said you were the best thing Dan ever brought home. And he really loved that dog."),
    ],
  },
  {
    file: "Best man speech_final_v2 (mum's edits).docx", from: 'Best man speech_final.docx', by: 'Carol', saved: '2026-05-19T08:30:00Z', saves: 23, minutes: 184,
    edits: [
      cut('Some of you'),
      change('Dan is loyal', "Dan is loyal, he is kind, and he has never once been on time. He gets that from his father's side."),
    ],
  },
  {
    file: 'Best man speech_FINAL_FINAL.docx', from: "Best man speech_final_v2 (mum's edits).docx", by: 'Tom', saved: '2026-05-20T21:15:00Z', saves: 31, minutes: 246,
    edits: [
      change('Dan is loyal', "Dan is loyal, he is kind, and he has never once been on time. He gets that from his father's side. He was late today. I have a photo."),
      add('On their third', 'He proposed on a beach in Wales, in February, in the rain. She said yes before he had finished, because she could not feel her feet.'),
      add('So here is', 'Put the bins out without being asked. It is the only love letter that comes every week.'),
      add('Put the bins', 'I was asked to say something about love, so I looked it up. It said: see patience.'),
    ],
  },
  { file: 'Copy of Best man speech_FINAL_FINAL (1).docx', sameAs: 'Best man speech_FINAL_FINAL.docx' },
  {
    file: 'Document1 (3).docx', from: 'Best man speech_FINAL_FINAL.docx', by: 'Tom', saved: '2026-05-21T00:47:00Z', saves: 40, minutes: 318,
    edits: [
      change('On their third', 'On their third date he told her he could cook. She ate it anyway, and she stayed. That was when I knew.'),
      change('So here is', 'So here is my advice, from a man who has never been married. Say sorry first. Find out why later. Nobody ever won a row about a dishwasher.'),
      add('I was asked', 'Thank you to both families for the food, the flowers and the marquee, which I am told has very nearly been paid for.'),
      add('Thank you to both', "I'm not crying. It's the lighting in here."),
      add("I'm not crying", 'Dan, you have been my best friend since the sandwich. I would not swap you for anyone. I have tried.'),
      change('Please raise', 'Now please stand up, if you still can. To Priya and Dan.'),
    ],
  },
  {
    file: 'Best man speech_FINAL_REAL_USE_THIS.docx', from: 'Best man speech_final.docx', by: 'Tom', saved: '2026-05-23T07:20:00Z', saves: 20, minutes: 172,
    edits: [
      change('Some of you', 'Some of you have asked about Amsterdam. The swan was fine, and the police were very understanding.'),
    ],
  },
  {
    file: 'final_invoice_marquee.docx', by: 'Canopy Hire', saved: '2026-05-12T10:03:00Z', saves: 2, minutes: 6,
    text: [
      'Invoice 0417 for one marquee, twelve metres by nine, with sides.',
      'Delivery is on Friday. Collection is on Sunday, wind permitting.',
      'Thank you for the deposit. The balance is due in fourteen days.',
      'We accept no responsibility for anything that happens on the tables.',
    ],
  },
];

/** What turned up in the folder each day, for an agent that looks in the evening. */
export const days = {
  monday: ['Best man speech.docx', 'Best man speech v2.docx', "Nadia's final", 'final_invoice_marquee.docx'],
  thursday: [
    'Best man speech_final.docx', // on top of hers
    "Best man speech_final_v2 (mum's edits).docx", 'Best man speech_FINAL_FINAL.docx', 'Copy of Best man speech_FINAL_FINAL (1).docx',
    'Document1 (3).docx',
  ],
  saturday: ['Best man speech_FINAL_REAL_USE_THIS.docx'],
};
