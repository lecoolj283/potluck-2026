// Leland's trivia questions for the Dec 12 potluck, in play order.
// answer = index of the right choice (0 = first). points defaults to 1.
// type "poll": everyone answers the yes/no prompt, and the room's real "yes" count picks the right range.
// tiebreak: true is the surprise ending, worth no points. After the last regular question:
// - no tie: the winner is announced, then "Bonus question?" is just for them (they type a name, any answer counts).
// - first place tied: "Tiebreaker?" is just for the tied players, picking from tieChoices; right answers stay in.
// The "tease" line shows first; the second line (text) and the answer box or choices appear teaseMs later.
// type "text": phones type an answer instead of picking one, and every answer sent in counts as right.
// photos: files in public/trivia/ shown over the big screen (and on phones) when the answer is revealed.
// shout: the host remote (/trivia?remote) can type in a dog name someone shouts; the big screen reveals it as
// "the answer" with the real answer in the corner. Phones are still scored on the real answer.
// art: which little drawing sits beside the question on the big screen (drawn in public/trivia/index.html).
// It shows the topic and must never give the answer away.
// Items marked DRAFT still need Leland's real choices or answer.

export const QUESTIONS = [
  { art: "film", text: "What is the most popular Christmas movie of all time?", // DRAFT: Leland picks the answer
    choices: ["Home Alone", "Elf", "It's a Wonderful Life", "The Grinch"], answer: 0 },
  { art: "plate", text: "What famous food do people in Japan eat for Christmas?",
    choices: ["Sushi", "KFC fried chicken", "Ramen", "Christmas ham"], answer: 1,
    note: "Thanks to a 1974 ad campaign, families order their KFC buckets weeks ahead." },
  { art: "music", text: "What is Cody's least favorite song?",
    choices: ["Baby Shark", "Africa", "Macarena", "Friday"], answer: 1 },
  { art: "dumbbell", text: "How many pull-ups can Jesse do?", // DRAFT: Leland supplies the real number
    choices: ["Fewer than 10", "10 to 19", "20 to 29", "30 or more"], answer: 1 },
  { art: "music", text: "What is the most popular Christmas song of all time?", // DRAFT: Leland picks the answer
    choices: ["All I Want for Christmas Is You", "White Christmas", "Jingle Bells", "Last Christmas"], answer: 0 },
  { art: "plate", text: "What is the most popular Christmas dish of all time?", // DRAFT: Leland picks the answer
    choices: ["Roast turkey", "Glazed ham", "Roast beef", "Tamales"], answer: 0 },
  { art: "book", text: "The woman who got Thanksgiving made a national holiday also wrote which nursery rhyme?",
    choices: ["Twinkle Twinkle Little Star", "Mary Had a Little Lamb", "Humpty Dumpty", "Jack and Jill"], answer: 1,
    note: "Sarah Josepha Hale wrote to presidents for 17 years until Lincoln made it official in 1863." },
  { art: "plate", text: "At the 1621 feast that inspired Thanksgiving, which meat do we know was served?",
    choices: ["Turkey", "Ham", "Venison (deer)", "Duck"], answer: 2,
    note: "The Wampanoag brought five deer. Turkey is only a maybe." },
  { art: "calendar", text: "How long did that first Thanksgiving feast last?",
    choices: ["One afternoon", "One day", "Three days", "A week"], answer: 2,
    note: "About 90 Wampanoag and 50 Pilgrims ate together for three days." },
  { art: "film", text: "To survive hours in the Grinch makeup, Jim Carrey got coaching from whom?",
    choices: ["A yoga master", "A deep-sea diver", "A CIA expert in resisting torture", "A Navy pilot", "Ruslan"], answer: 2,
    note: "The makeup took about 8 hours a day at first. Carrey said it felt like being buried alive." },
  { art: "santahat", text: "How many \"The Santa Clause\" movies has Tim Allen starred in?",
    choices: ["2", "3", "4", "5"], answer: 1,
    note: "1994, 2002 and 2006. \"The Santa Clauses\" (2022) is a TV series." },
  { art: "rocket", text: "Which was the first song ever played in space?",
    choices: ["Silent Night", "Jingle Bells", "Rudolph the Red-Nosed Reindeer", "Deck the Halls"], answer: 1,
    note: "In Dec 1965, Gemini 6 astronauts played it on a harmonica and bells they snuck aboard." },
  { art: "globe", text: "Which holiday is celebrated by the most people worldwide?",
    choices: ["Halloween", "Thanksgiving", "Christmas", "New Year's"], answer: 3,
    note: "Almost every country marks January 1. Christmas is second, with over 2 billion people." },
  { art: "clock", text: "How many people here have run a marathon?", type: "poll",
    prompt: "First, have you run a marathon?",
    choices: ["4 or fewer", "5 to 7", "8 to 10", "11 to 15", "16 or more"],
    ranges: [[0, 4], [5, 7], [8, 10], [11, 15], [16, 9999]] },
  { art: "paw", text: "How old is my dog?", points: 2,
    choices: ["Less than 1", "2", "6", "12", "23"], answer: 2,
    note: "Kite is 6!" },
  { art: "paw", tiebreak: true, tease: "Out of everyone here, who has the cutest dog?", teaseMs: 3000,
    text: "And what's my dog's name?", type: "text", answerText: "Kite", // bonus: the winner types a name, any answer counts
    tieChoices: ["Comet", "Kite", "Biscuit", "Mochi"], tieAnswer: 1, // tiebreaker: only the tied players answer, multiple choice
    photos: ["kite-1.jpg", "kite-2.jpg", "kite-4.jpg", "kite-3.jpg"], shout: true },
]
