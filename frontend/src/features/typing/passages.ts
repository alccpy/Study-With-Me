/**
 * Original practice text written for Study Haven (no third-party material).
 * English levels are ordered sentence pools: any run of consecutive sentences reads as one paragraph.
 * Programming snippets are short original examples for each supported language.
 */
export const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert', 'programming'] as const;
export type Difficulty = (typeof LEVELS)[number];
export const LANGUAGES = ['cpp', 'java', 'python', 'javascript', 'sql', 'html-css'] as const;
export type Language = (typeof LANGUAGES)[number];
export const LEVEL_LABEL: Record<Difficulty, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert', programming: 'Programming' };
export const LANGUAGE_LABEL: Record<Language, string> = { cpp: 'C++', java: 'Java', python: 'Python', javascript: 'JavaScript', sql: 'SQL', 'html-css': 'HTML/CSS' };

export const SENTENCES: Record<Exclude<Difficulty, 'programming'>, string[]> = {
  beginner: [
    'The cat sat on the warm mat.', 'A small bird sang in the green tree.', 'I like to read a good book at home.',
    'The sun is up and the sky is blue.', 'We eat lunch at the big table.', 'My dog runs fast in the park.',
    'It is fun to play with a red ball.', 'She put a hat on her head.', 'The rain fell on the roof all day.',
    'He had a cup of hot tea.', 'We can see the moon at night.', 'A little fish swims in the pond.',
    'Mom made a cake for the party.', 'The bus stops at the end of the street.', 'I help my dad wash the car.',
    'The wind blew the leaves off the tree.', 'Please open the door and come in.', 'My bag is full of books and pens.',
    'The baby laughs when she sees the dog.', 'We walk to school with our friends.', 'He wrote his name at the top of the page.',
    'The soup is hot, so wait a bit.', 'I can jump over the little box.', 'The farmer has a cow and a horse.',
    'Our class sings a song every morning.', 'She fed the ducks near the lake.', 'There is a lamp on my desk.',
    'The snow was soft and white.', 'I draw a house with a big door.', 'We plant seeds in the garden each spring.',
    'The clock on the wall says ten.', 'A kind man gave me a map.', 'My sister and I play a game after dinner.',
    'The train is long and very loud.', 'I keep my shoes by the front door.', 'He ate an apple and a piece of bread.',
    'The kitten sleeps in a basket by the fire.', 'We said good night and went to bed.', 'The road to town is long but flat.',
    'She found a shiny coin in the grass.', 'Today we will paint a picture of the sea.', 'The boy rode his bike up the hill.',
    'A warm bath helps me rest at night.', 'The moon was bright, and the stars were out.', 'We love to sit together and tell stories.',
    'I wash my hands before I eat my lunch.', 'The shop on our street sells fresh milk and eggs.', 'My uncle has a boat that he keeps by the water.',
    'We made a snowman and gave him a long red scarf.', 'The teacher read us a story about a brave little mouse.', 'On Sunday we go to the park and fly a kite.',
    'The flowers in the pot need water every day.', 'I put my coat on because it was cold outside.', 'A big yellow bus took us to the farm.',
    'My friend and I share a sandwich at noon.',
  ],
  intermediate: [
    'Learning a new skill takes patience, but each small step adds up over time.', 'The library opens at nine, and the quiet rooms fill quickly.',
    'When the weather turns cold, people gather around warm kitchens and share stories.', 'A good routine makes difficult tasks feel much more manageable.',
    'She packed a notebook, two pencils, and a bottle of water before leaving.', 'The river winds through the valley, passing farms and old stone bridges.',
    'Many students find that short breaks help them remember what they have read.', 'He carefully measured the flour and mixed it with the eggs.',
    'On Saturday morning the market was busy with fresh fruit, bread, and flowers.', 'If you practice a little every day, your progress will surprise you.',
    'The teacher explained the problem slowly, then asked the class to try again.', 'A small lamp on the desk gave the room a soft, golden glow.',
    'They planned the trip together, choosing a quiet village near the coast.', 'Good friends listen closely and celebrate each other\'s successes.',
    'The train arrived late, so we waited on the platform and watched the clouds.', 'It is easier to focus when your desk is tidy and your phone is away.',
    'The garden was full of tomatoes, herbs, and bright yellow sunflowers.', 'After a long walk, we sat by the lake and shared a simple lunch.',
    'Her favorite part of the day was the hour before sunrise, when everything was calm.', 'The museum has a new exhibit about ships, maps, and brave explorers.',
    'He kept a small journal where he wrote down one good thing each evening.', 'We painted the fence white, and it looked brand new by the afternoon.',
    'When the music started, the whole room began to clap in time.', 'A steady breeze carried the smell of fresh bread down the street.',
    'The cat watched the birds from the window, twitching her tail with interest.', 'Please remember to save your work before closing the program.',
    'Rain tapped gently on the glass while the kettle slowly came to a boil.', 'Our neighbors grow vegetables and often leave a basket on the porch.',
    'The coach reminded the team to stay calm, work together, and enjoy the game.', 'You can learn a great deal by asking simple questions and listening well.',
    'She tied her boots, grabbed her coat, and stepped out into the crisp morning air.', 'The old clock in the hall chimed twelve times, and the house fell silent.',
    'Soup tastes better when it simmers slowly with onions, carrots, and a little pepper.', 'The children built a fort from blankets and read stories inside it.',
    'A tidy list can turn a stressful week into a series of small, clear tasks.', 'Under the bright moon, the quiet street looked like a painting.',
    'He felt proud when he finished the puzzle after three long evenings.', 'The bakery on the corner sells warm rolls, sweet buns, and crunchy bread.',
    'We learned that consistent effort beats a single burst of energy.', 'The path led past a small waterfall and into a cool, shady forest.',
  ],
  advanced: [
    'Effective study habits rely less on long hours than on steady, deliberate practice.', 'Researchers have found that spacing out review sessions significantly improves long-term memory.',
    'The architect balanced natural light, durable materials, and a modest budget to design the community center.', 'Although the forecast predicted showers, the afternoon turned unexpectedly clear and warm.',
    'Cooperation between neighboring towns allowed them to restore the historic harbor within three years.', 'A thoughtful question often reveals more about a problem than a confident answer.',
    'During the festival, musicians from twelve countries performed on stages scattered across the old town.', 'Because the experiment required precise measurements, every step was recorded in careful detail.',
    'The committee reviewed more than 200 proposals before selecting four projects for funding.', 'Maintaining a healthy routine involves adequate sleep, regular movement, and meaningful rest.',
    'She argued that curiosity, rather than competition, is the most reliable engine of learning.', 'The ferry crosses the bay twice daily, weather permitting, carrying commuters and cargo alike.',
    'Many languages borrow words freely, which explains why vocabulary often tells a story about trade and travel.', 'Engineers tested the bridge under heavy loads to confirm that it met every safety standard.',
    'Instead of rushing, the pianist paused briefly, allowing the final chord to resonate through the hall.', 'In the early hours, the harbor was quiet; only gulls and distant engines disturbed the calm.',
    'Reliable data, clear communication, and honest feedback form the foundation of any successful team.', 'The novel follows a young cartographer who discovers that every map she draws begins to change the land.',
    'Volunteers planted nearly 5,000 saplings along the riverbank, hoping to prevent erosion and shelter wildlife.', 'Critics praised the film\'s patient pacing, even though some viewers found it slow.',
    'Balancing ambition with realistic planning is a skill that improves with experience and reflection.', 'The professor encouraged students to challenge assumptions, test ideas, and revise conclusions when evidence changes.',
    'Early explorers relied on stars, currents, and seasonal winds to navigate vast stretches of open water.', 'When the power failed, neighbors shared candles, blankets, and hot meals until morning.',
    'A well-organized notebook transforms scattered thoughts into a clear record that can be reviewed and refined.', 'The city\'s new tram line reduced traffic downtown and shortened many daily commutes by twenty minutes.',
    'Patience is not merely waiting; it is staying composed and productive while progress unfolds slowly.', 'Several species of migratory birds stop at the wetlands each autumn to rest and feed.',
    'After months of practice, her careful, steady typing had become both faster and remarkably accurate.', 'The recipe requires gentle heat, constant stirring, and a willingness to taste as you go.',
    'Public libraries remain valuable because they offer quiet space, trustworthy information, and free access for everyone.', 'The expedition\'s success depended on meticulous planning, reliable equipment, and the trust of every member.',
    'Light from the lighthouse swept across the water, guiding late fishing boats safely toward shore.', 'Some problems yield only to persistence, while others dissolve the moment you look at them differently.',
    'Strong writing is clear, concise, and considerate of the reader\'s time and attention.', 'The village celebrates the harvest each October with music, lanterns, and an enormous communal feast.',
    'Rather than memorizing facts, the course teaches students to ask better questions and evaluate answers critically.', 'By midnight, the snow had buried the road, and the town woke to a hushed, glittering landscape.',
  ],
  expert: [
    'Notwithstanding considerable skepticism, the committee\'s unanimous endorsement (announced on 14 March) reshaped the municipal budget.', 'Her argument, though elegantly phrased, overlooked a fundamental asymmetry: incentives rarely align with intentions.',
    'The manuscript, annotated in three distinct hands, exhibits idiosyncratic punctuation; scholars still debate its provenance.', 'Meticulous calibration, repeated across 1,024 trials, yielded a variance of merely 0.003 percent.',
    '"Ambiguity," the philosopher remarked, "is the quiet companion of every genuinely original idea."', 'Unprecedented rainfall exacerbated the ongoing infrastructural deterioration, prompting emergency legislation.',
    'The orchestra\'s conductor insisted on rehearsing the pianissimo passage until its fragile shimmer was flawless.', 'Epistemic humility - acknowledging what remains unknown - distinguishes rigorous inquiry from mere assertion.',
    'Encryption protocols (symmetric or otherwise) depend upon computational infeasibility rather than absolute secrecy.', 'Cartographers of the sixteenth century frequently embellished uncharted regions with imaginative, occasionally fanciful, creatures.',
    'Whereas the first hypothesis proved untenable, the second withstood rigorous scrutiny; consequently, funding was extended.', 'Phosphorescent plankton illuminated the wake, tracing luminous, ephemeral filaments across the obsidian water.',
    'Although frequently misattributed, the aphorism appears in a correspondence dated 1887 [catalogued as item 42-B].', 'Simultaneously ambitious and cautious, the proposal balanced innovation against regulatory constraints.',
    'The archaeologists unearthed ceramic fragments, bronze implements, and a remarkably intact mosaic beneath the thirteenth-century cloister.', 'Cognizant of the risks, the surgeon rehearsed the procedure repeatedly before operating on Tuesday.',
    'Quintessentially pragmatic, she preferred empirical verification to elaborate, speculative theorizing.', 'Between 2:30 p.m. and 4:45 p.m., the observatory recorded eleven anomalous, high-frequency signals.',
    'The ambassador\'s conciliatory rhetoric belied a stubbornly inflexible negotiating position.', 'Linguists contend that syntax, morphology, and phonology interact in subtle, frequently unpredictable ways.',
    'Rigorous peer review, albeit time-consuming, safeguards the integrity of scientific literature.', 'A labyrinthine network of canals, locks, and aqueducts once connected the entire region\'s commerce.',
    'Despite exhaustive deliberation, the jury could not reconcile the witnesses\' conflicting testimony.', 'Her memoir - candid, wry, and unsentimental - chronicles four decades of unconventional scholarship.',
    'Photosynthetic efficiency varies considerably; consequently, agronomists scrutinize chlorophyll concentrations in every cultivar.', 'The sculptor\'s asymmetrical forms, cast in oxidized copper, evoke both fragility and permanence.',
    'Contemporary economists increasingly emphasize behavioral anomalies that classical models failed to anticipate.', 'Throughout the symposium, delegates grappled with contentious questions of jurisdiction, accountability, and precedent.',
    'Subtle shifts in tone - a hesitation, an elliptical phrase - often convey more than explicit declarations.', 'The glacier\'s retreat, documented annually since 1952, accelerated markedly after the 1990s.',
    'Conscientious archivists catalogue, preserve, and digitize fragile records so future historians can consult them.', 'Prudence, not timidity, motivated the engineers\' insistence on redundant safety mechanisms.',
    'Ephemeral though it seemed, the movement bequeathed enduring institutions, journals, and a lexicon still in use.', 'Technically feasible does not necessarily mean ethically defensible; the distinction deserves scrupulous attention.',
    'An inscrutable smile, half-concealed beneath a wide-brimmed hat, was all the portrait revealed.', 'Pursuing fluency requires deliberate repetition, immediate feedback, and unwavering attention to accuracy.',
    'The treaty\'s ratification, contingent upon twenty-seven separate approvals, took nearly a decade to finalize.', 'Quixotic as the venture appeared, its founders pursued it with remarkable discipline and humor.',
  ],
};

export const SNIPPETS: Record<Language, string[]> = {
  cpp: [
    'int sum(int a, int b) {\n  return a + b;\n}',
    'for (int i = 0; i < 5; i++) {\n  std::cout << i << "\\n";\n}',
    'std::vector<int> nums = {3, 1, 2};\nstd::sort(nums.begin(), nums.end());',
  ],
  java: [
    'public static int square(int n) {\n  return n * n;\n}',
    'List<String> names = new ArrayList<>();\nnames.add("Mia");\nnames.add("Leo");',
    'for (String name : names) {\n  System.out.println(name);\n}',
  ],
  python: [
    'def greet(name):\n  return "Hello, " + name',
    'total = 0\nfor n in range(1, 6):\n  total += n\nprint(total)',
    'words = ["cat", "dog", "bird"]\nlengths = [len(w) for w in words]',
  ],
  javascript: [
    'const add = (a, b) => a + b;\nconsole.log(add(2, 3));',
    'const fruits = ["apple", "pear"];\nfruits.forEach((f) => console.log(f));',
    'function isEven(n) {\n  return n % 2 === 0;\n}',
  ],
  sql: [
    'SELECT name, email\nFROM users\nWHERE active = true\nORDER BY name;',
    'INSERT INTO tasks (title, status)\nVALUES (\'Read\', \'todo\');',
    'SELECT status, COUNT(*)\nFROM tasks\nGROUP BY status;',
  ],
  'html-css': [
    '<div class="card">\n  <h2>Title</h2>\n  <p>Hello</p>\n</div>',
    '.card {\n  padding: 16px;\n  border-radius: 8px;\n  color: #333;\n}',
    '<ul>\n  <li>One</li>\n  <li>Two</li>\n</ul>',
  ],
};
