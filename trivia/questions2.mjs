// Trivia 2: a second game for the potluck, picked from the 65-question holiday list
// (/mnt/project-files/trivia/trivia2-65-questions.md). Built by mk2.py; same format as questions.mjs.
// No surprise ending here: a tie at the top goes straight to the random pick.

export const QUESTIONS2 = [
  {"art": "film", "text": "In Elf, which of these is NOT one of the four main elf food groups?", "choices": ["Syrup", "Hot cocoa", "Candy", "Candy canes"], "answer": 1}, // #2
  {"art": "paw", "text": "What is the name of the Grinch's dog?", "choices": ["Buddy", "Max", "Duke", "Cindy"], "answer": 1}, // #4
  {"art": "bell", "text": "In It's a Wonderful Life, what happens every time a bell rings?", "choices": ["Someone falls in love", "An angel gets its wings", "It starts to snow", "Santa takes off"], "answer": 1}, // #5
  {"art": "film", "text": "Who voices the conductor in The Polar Express?", "choices": ["Jim Carrey", "Robin Williams", "Tim Allen", "Tom Hanks"], "answer": 3}, // #6
  {"art": "film", "text": "In A Charlie Brown Christmas, who explains what Christmas is all about?", "choices": ["Snoopy", "Lucy", "Charlie Brown", "Linus"], "answer": 3}, // #8
  {"art": "snowman", "text": "What brings Frosty the Snowman to life?", "choices": ["A wish", "A snowstorm", "A magic scarf", "A magic hat"], "answer": 3}, // #10
  {"art": "film", "text": "In Elf, which department store does Buddy end up working in?", "choices": ["Macy's", "Gimbels", "Sears", "Bloomingdale's"], "answer": 1}, // #12
  {"art": "music", "text": "In Mean Girls, which song do the Plastics dance to at the talent show?", "choices": ["Jingle Bell Rock", "Last Christmas", "Let It Snow", "Santa Baby"], "answer": 0}, // #13
  {"art": "film", "text": "In The Nightmare Before Christmas, who is the Pumpkin King?", "choices": ["The Mayor", "Lock", "Oogie Boogie", "Jack Skellington"], "answer": 3}, // #14
  {"art": "film", "text": "Which action movie, set at an office Christmas party, features the hero John McClane?", "choices": ["Rambo", "Lethal Weapon", "Die Hard", "Speed"], "answer": 2}, // #15
  {"art": "gift", "text": "In \"The Twelve Days of Christmas,\" what is the gift on the fifth day?", "choices": ["Five turtle doves", "Five golden rings", "Five French hens", "Five geese"], "answer": 1}, // #16
  {"art": "gift", "text": "If you add up every gift in \"The Twelve Days of Christmas,\" how many are there?", "choices": ["78", "144", "288", "364"], "answer": 3}, // #17
  {"art": "reindeer", "text": "Counting Rudolph, how many reindeer pull Santa's sleigh?", "choices": ["8", "9", "10", "12"], "answer": 1}, // #18
  {"art": "music", "text": "Who wrote and sang \"Feliz Navidad\"?", "choices": ["Carlos Santana", "Julio Iglesias", "José Feliciano", "Ricky Martin"], "answer": 2}, // #19
  {"art": "music", "text": "In \"We Wish You a Merry Christmas,\" what do the singers demand?", "choices": ["Fruitcake", "Eggnog", "Figgy pudding", "Candy canes"], "answer": 2}, // #20
  {"art": "music", "text": "Which duo recorded \"Last Christmas\"?", "choices": ["Wham!", "Eurythmics", "Simon & Garfunkel", "Hall & Oates"], "answer": 0}, // #21
  {"art": "tree", "text": "How old was Brenda Lee when she recorded \"Rockin' Around the Christmas Tree\"?", "choices": ["13", "19", "25", "31"], "answer": 0}, // #22
  {"art": "music", "text": "Which Beatle recorded \"Wonderful Christmastime\"?", "choices": ["Ringo Starr", "John Lennon", "Paul McCartney", "George Harrison"], "answer": 2}, // #23
  {"art": "star", "text": "\"Silent Night\" was first written in which language?", "choices": ["English", "Latin", "German", "French"], "answer": 2}, // #24
  {"art": "music", "text": "Which singer is famous for \"Blue Christmas\"?", "choices": ["Elvis Presley", "Johnny Cash", "Dean Martin", "Frank Sinatra"], "answer": 0}, // #25
  {"art": "music", "text": "\"Chestnuts roasting on an open fire\" is the first line of which song?", "choices": ["The Christmas Song", "Silver Bells", "White Christmas", "Winter Wonderland"], "answer": 0}, // #26
  {"art": "reindeer", "text": "Donner and Blitzen get their names from words meaning what?", "choices": ["Fast and faster", "Thunder and lightning", "Snow and ice", "Day and night"], "answer": 1}, // #28
  {"art": "snowman", "text": "In \"Frosty the Snowman,\" what is Frosty's nose made of?", "choices": ["A lump of coal", "A pinecone", "A carrot", "A button"], "answer": 3}, // #30
  {"art": "tree", "text": "Which country is credited with starting the Christmas tree tradition?", "choices": ["Russia", "England", "Norway", "Germany"], "answer": 3}, // #31
  {"art": "flower", "text": "The poinsettia comes from which country?", "choices": ["Spain", "Mexico", "Brazil", "India"], "answer": 1}, // #32
  {"art": "santahat", "text": "Which company's 1930s ads helped make the jolly, red-suited Santa famous?", "choices": ["Macy's", "Hershey's", "Pepsi", "Coca-Cola"], "answer": 3}, // #34
  {"art": "reindeer", "text": "Rudolph was invented in 1939 for which department store's coloring book?", "choices": ["Woolworth's", "Sears", "Macy's", "Montgomery Ward"], "answer": 3}, // #35
  {"art": "moon", "text": "What is the name of the horned creature who punishes naughty children in Alpine folklore?", "choices": ["Krampus", "Belsnickel", "The Yeti", "Grendel"], "answer": 0}, // #37
  {"art": "star", "text": "Which president made Christmas a federal holiday in 1870?", "choices": ["Teddy Roosevelt", "George Washington", "Abraham Lincoln", "Ulysses S. Grant"], "answer": 3}, // #38
  {"art": "mug", "text": "What spice is traditionally sprinkled on top of eggnog?", "choices": ["Nutmeg", "Ginger", "Cloves", "Cinnamon"], "answer": 0}, // #41
  {"art": "ghost", "text": "In A Christmas Carol, how many ghosts visit Scrooge in total?", "choices": ["2", "3", "4", "5"], "answer": 2, "note": "Marley, plus Past, Present and Yet to Come."}, // #43
  {"art": "tophat", "text": "What is Scrooge's first name?", "choices": ["Bartholomew", "Ebenezer", "Cornelius", "Jacob"], "answer": 1}, // #44
  {"art": "star", "text": "Tinsel was originally made from thin strips of what?", "choices": ["Real silver", "Glass", "Tin", "Gold"], "answer": 0}, // #46
  {"art": "book", "text": "The \"X\" in \"Xmas\" comes from which language's letter for \"Christ\"?", "choices": ["German", "Latin", "Hebrew", "Greek"], "answer": 3}, // #47
  {"art": "house", "text": "Gingerbread houses became popular after which fairy tale?", "choices": ["Cinderella", "Hansel and Gretel", "Snow White", "Rapunzel"], "answer": 1}, // #48
  {"art": "bulb", "text": "Whose company strung up the first electric Christmas tree lights in 1882?", "choices": ["Thomas Edison", "Henry Ford", "Alexander Graham Bell", "Nikola Tesla"], "answer": 0}, // #49
  {"art": "sprig", "text": "What color are the berries on mistletoe?", "choices": ["Blue", "Black", "Red", "White"], "answer": 3}, // #50
  {"art": "snowman", "text": "How many points does a snowflake have?", "choices": ["4", "5", "6", "8"], "answer": 2}, // #51
  {"art": "globe", "text": "Christmas Island belongs to which country?", "choices": ["New Zealand", "United Kingdom", "Australia", "Chile"], "answer": 2}, // #52
  {"art": "gift", "text": "Boxing Day falls on which date?", "choices": ["December 24", "December 26", "December 31", "January 1"], "answer": 1}, // #53
  {"art": "football", "text": "Which NFL team has hosted a Thanksgiving game almost every year since 1934?", "choices": ["Green Bay Packers", "Chicago Bears", "Dallas Cowboys", "Detroit Lions"], "answer": 3}, // #54
  {"art": "balloon", "text": "Which character was the first giant balloon in the Macy's Thanksgiving Day Parade, in 1927?", "choices": ["Popeye", "Mickey Mouse", "Felix the Cat", "Snoopy"], "answer": 2}, // #55
  {"art": "balloon", "text": "Which character has had the most balloons in the Macy's parade?", "choices": ["Garfield", "Pikachu", "Snoopy", "Spider-Man"], "answer": 2}, // #56
  {"art": "turkey", "text": "What is the fleshy flap that hangs over a turkey's beak called?", "choices": ["A snood", "A comb", "A gobble", "A wattle"], "answer": 0}, // #57
  {"art": "turkey", "text": "Which state raises the most turkeys?", "choices": ["Minnesota", "North Carolina", "Texas", "Iowa"], "answer": 0}, // #58
  {"art": "calendar", "text": "In which month does Canada celebrate Thanksgiving?", "choices": ["September", "October", "November", "December"], "answer": 1}, // #60
  {"art": "berries", "text": "What do ripe cranberries do when you drop them?", "choices": ["Bounce", "Change color", "Sink in water", "Split open"], "answer": 0}, // #61
  {"art": "turkey", "text": "Which president started the official tradition of pardoning a turkey every year, in 1989?", "choices": ["Bill Clinton", "Jimmy Carter", "Ronald Reagan", "George H. W. Bush"], "answer": 3}, // #62
  {"art": "candle", "text": "How many nights does Hanukkah last?", "choices": ["5", "7", "8", "12"], "answer": 2}, // #63
  {"art": "film", "text": "In How the Grinch Stole Christmas, which town does the Grinch steal Christmas from?", "choices": ["Halloween Town", "North Pole", "Bedford Falls", "Whoville"], "answer": 3}, // #66
]
