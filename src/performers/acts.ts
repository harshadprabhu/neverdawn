/**
 * Neverdawn master act roster.
 * Names and lineups are transcribed from the user's supplied roster.
 * assetStatus is intentionally "pending": this file is configuration, not proof
 * that likeness assets exist, are licensed, or have been approved.
 */
export type ActCategory = "rock" | "rap" | "dj";
export type AssetStatus = "pending" | "in-production" | "review" | "approved";
export interface ActMember {
  id: string;
  name: string;
  stageRole: string;
  deceased: boolean;
  assetStatus: AssetStatus;
}
export interface ActConfig {
  id: string;
  name: string;
  category: ActCategory;
  genre: string;
  members: ActMember[];
  /** Unnamed supporting roles are kept as units; no people are invented. */
  supportingUnits: string[];
}
export const acts: ActConfig[] = [
  {
    "id": "linkin-park",
    "name": "Linkin Park",
    "category": "rock",
    "genre": "Nu metal / alternative",
    "members": [
      {
        "id": "chester-bennington",
        "name": "Chester Bennington",
        "stageRole": "vocals",
        "deceased": true,
        "assetStatus": "pending"
      },
      {
        "id": "mike-shinoda",
        "name": "Mike Shinoda",
        "stageRole": "rap, keys",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "brad-delson",
        "name": "Brad Delson",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "dave-farrell",
        "name": "Dave Farrell",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "rob-bourdon",
        "name": "Rob Bourdon",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "joe-hahn",
        "name": "Joe Hahn",
        "stageRole": "DJ",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "imagine-dragons",
    "name": "Imagine Dragons",
    "category": "rock",
    "genre": "Pop rock",
    "members": [
      {
        "id": "dan-reynolds",
        "name": "Dan Reynolds",
        "stageRole": "vocals",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "wayne-sermon",
        "name": "Wayne Sermon",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "ben-mckee",
        "name": "Ben McKee",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "andrew-tolman",
        "name": "Andrew Tolman",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "queen",
    "name": "Queen",
    "category": "rock",
    "genre": "Rock",
    "members": [
      {
        "id": "freddie-mercury",
        "name": "Freddie Mercury",
        "stageRole": "vocals, piano",
        "deceased": true,
        "assetStatus": "pending"
      },
      {
        "id": "brian-may",
        "name": "Brian May",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "john-deacon",
        "name": "John Deacon",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "roger-taylor",
        "name": "Roger Taylor",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "coldplay",
    "name": "Coldplay",
    "category": "rock",
    "genre": "Pop rock",
    "members": [
      {
        "id": "chris-martin",
        "name": "Chris Martin",
        "stageRole": "vocals, piano",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "jonny-buckland",
        "name": "Jonny Buckland",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "guy-berryman",
        "name": "Guy Berryman",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "will-champion",
        "name": "Will Champion",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "black-sabbath",
    "name": "Black Sabbath",
    "category": "rock",
    "genre": "Heavy metal",
    "members": [
      {
        "id": "ozzy-osbourne",
        "name": "Ozzy Osbourne",
        "stageRole": "vocals",
        "deceased": true,
        "assetStatus": "pending"
      },
      {
        "id": "tony-iommi",
        "name": "Tony Iommi",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "geezer-butler",
        "name": "Geezer Butler",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "bill-ward",
        "name": "Bill Ward",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "ac-dc",
    "name": "AC/DC",
    "category": "rock",
    "genre": "Hard rock",
    "members": [
      {
        "id": "brian-johnson",
        "name": "Brian Johnson",
        "stageRole": "vocals",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "angus-young",
        "name": "Angus Young",
        "stageRole": "lead guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "stevie-young",
        "name": "Stevie Young",
        "stageRole": "rhythm guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "chris-chaney",
        "name": "Chris Chaney",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "matt-laug",
        "name": "Matt Laug",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "metallica",
    "name": "Metallica",
    "category": "rock",
    "genre": "Heavy metal",
    "members": [
      {
        "id": "james-hetfield",
        "name": "James Hetfield",
        "stageRole": "vocals, guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "kirk-hammett",
        "name": "Kirk Hammett",
        "stageRole": "lead guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "robert-trujillo",
        "name": "Robert Trujillo",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "lars-ulrich",
        "name": "Lars Ulrich",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "guns-n-roses",
    "name": "Guns N' Roses",
    "category": "rock",
    "genre": "Hard rock",
    "members": [
      {
        "id": "axl-rose",
        "name": "Axl Rose",
        "stageRole": "vocals",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "slash",
        "name": "Slash",
        "stageRole": "lead guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "duff-mckagan",
        "name": "Duff McKagan",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "richard-fortus",
        "name": "Richard Fortus",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "dizzy-reed",
        "name": "Dizzy Reed",
        "stageRole": "keys",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "melissa-reese",
        "name": "Melissa Reese",
        "stageRole": "synth",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "isaac-carpenter",
        "name": "Isaac Carpenter",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "foo-fighters",
    "name": "Foo Fighters",
    "category": "rock",
    "genre": "Alternative rock",
    "members": [
      {
        "id": "dave-grohl",
        "name": "Dave Grohl",
        "stageRole": "vocals, guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "chris-shiflett",
        "name": "Chris Shiflett",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "pat-smear",
        "name": "Pat Smear",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "nate-mendel",
        "name": "Nate Mendel",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "rami-jaffee",
        "name": "Rami Jaffee",
        "stageRole": "keys",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "ilan-rubin",
        "name": "Ilan Rubin",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "red-hot-chili-peppers",
    "name": "Red Hot Chili Peppers",
    "category": "rock",
    "genre": "Funk rock",
    "members": [
      {
        "id": "anthony-kiedis",
        "name": "Anthony Kiedis",
        "stageRole": "vocals",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "john-frusciante",
        "name": "John Frusciante",
        "stageRole": "guitar",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "flea",
        "name": "Flea",
        "stageRole": "bass",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "chad-smith",
        "name": "Chad Smith",
        "stageRole": "drums",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "eminem",
    "name": "Eminem",
    "category": "rap",
    "genre": "Hip hop",
    "members": [
      {
        "id": "eminem",
        "name": "Eminem",
        "stageRole": "lead rapper",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "mr-porter",
        "name": "Mr. Porter",
        "stageRole": "hype man",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "the-alchemist",
        "name": "The Alchemist",
        "stageRole": "DJ",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Live band (members not individually specified)"
    ]
  },
  {
    "id": "jay-z",
    "name": "JAY-Z",
    "category": "rap",
    "genre": "Hip hop",
    "members": [
      {
        "id": "jay-z",
        "name": "JAY-Z",
        "stageRole": "lead rapper",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "timbaland",
        "name": "Timbaland",
        "stageRole": "keys",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "DJ (not individually specified)",
      "Guitar (performer not individually specified)",
      "Drums (performer not individually specified)"
    ]
  },
  {
    "id": "kendrick-lamar",
    "name": "Kendrick Lamar",
    "category": "rap",
    "genre": "West Coast",
    "members": [
      {
        "id": "kendrick-lamar",
        "name": "Kendrick Lamar",
        "stageRole": "lead rapper",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Dancers (not individually specified)"
    ]
  },
  {
    "id": "nas",
    "name": "Nas",
    "category": "rap",
    "genre": "East Coast",
    "members": [
      {
        "id": "nas",
        "name": "Nas",
        "stageRole": "lead rapper",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "dj-green-lantern",
        "name": "DJ Green Lantern",
        "stageRole": "DJ",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Live band (members not individually specified)"
    ]
  },
  {
    "id": "2pac",
    "name": "2Pac",
    "category": "rap",
    "genre": "West Coast",
    "members": [
      {
        "id": "2pac",
        "name": "2Pac",
        "stageRole": "lead rapper",
        "deceased": true,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Two of the Outlawz (individuals not specified)"
    ]
  },
  {
    "id": "notorious-big",
    "name": "The Notorious B.I.G.",
    "category": "rap",
    "genre": "East Coast",
    "members": [
      {
        "id": "the-notorious-big",
        "name": "The Notorious B.I.G.",
        "stageRole": "lead rapper",
        "deceased": true,
        "assetStatus": "pending"
      },
      {
        "id": "puff-daddy",
        "name": "Puff Daddy",
        "stageRole": "supporting performer",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "lil-cease",
        "name": "Lil' Cease",
        "stageRole": "supporting rapper",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "dj-big-kap",
        "name": "DJ Big Kap",
        "stageRole": "DJ",
        "deceased": true,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "lil-wayne",
    "name": "Lil Wayne",
    "category": "rap",
    "genre": "Southern",
    "members": [
      {
        "id": "lil-wayne",
        "name": "Lil Wayne",
        "stageRole": "lead rapper",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "DJ (not individually specified)",
      "Drummer (not individually specified)"
    ]
  },
  {
    "id": "drake",
    "name": "Drake",
    "category": "rap",
    "genre": "Hip hop / R&B",
    "members": [
      {
        "id": "drake",
        "name": "Drake",
        "stageRole": "lead rapper / vocalist",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Solo stage configuration"
    ]
  },
  {
    "id": "snoop-dogg",
    "name": "Snoop Dogg",
    "category": "rap",
    "genre": "West Coast",
    "members": [
      {
        "id": "snoop-dogg",
        "name": "Snoop Dogg",
        "stageRole": "lead rapper",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Live band (members not individually specified)",
      "DJ (not individually specified)"
    ]
  },
  {
    "id": "nicki-minaj",
    "name": "Nicki Minaj",
    "category": "rap",
    "genre": "Hip hop / pop",
    "members": [
      {
        "id": "nicki-minaj",
        "name": "Nicki Minaj",
        "stageRole": "lead rapper / vocalist",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Dancers (not individually specified)",
      "Drums (performer not individually specified)",
      "Keys (performer not individually specified)"
    ]
  },
  {
    "id": "50-cent",
    "name": "50 Cent",
    "category": "rap",
    "genre": "East Coast",
    "members": [
      {
        "id": "50-cent",
        "name": "50 Cent",
        "stageRole": "lead rapper",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "tony-yayo",
        "name": "Tony Yayo",
        "stageRole": "supporting rapper",
        "deceased": false,
        "assetStatus": "pending"
      },
      {
        "id": "uncle-murda",
        "name": "Uncle Murda",
        "stageRole": "supporting rapper",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": [
      "Live band (members not individually specified)",
      "DJ (not individually specified)"
    ]
  },
  {
    "id": "martin-garrix",
    "name": "Martin Garrix",
    "category": "dj",
    "genre": "Big room / progressive house",
    "members": [
      {
        "id": "martin-garrix",
        "name": "Martin Garrix",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "david-guetta",
    "name": "David Guetta",
    "category": "dj",
    "genre": "EDM / dance pop",
    "members": [
      {
        "id": "david-guetta",
        "name": "David Guetta",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "tiesto",
    "name": "Tiësto",
    "category": "dj",
    "genre": "House / trance",
    "members": [
      {
        "id": "tiësto",
        "name": "Tiësto",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "armin-van-buuren",
    "name": "Armin van Buuren",
    "category": "dj",
    "genre": "Trance",
    "members": [
      {
        "id": "armin-van-buuren",
        "name": "Armin van Buuren",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "charlotte-de-witte",
    "name": "Charlotte de Witte",
    "category": "dj",
    "genre": "Techno",
    "members": [
      {
        "id": "charlotte-de-witte",
        "name": "Charlotte de Witte",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "avicii",
    "name": "Avicii",
    "category": "dj",
    "genre": "Progressive house",
    "members": [
      {
        "id": "avicii",
        "name": "Avicii",
        "stageRole": "DJ / electronic performer",
        "deceased": true,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "calvin-harris",
    "name": "Calvin Harris",
    "category": "dj",
    "genre": "Dance pop / house",
    "members": [
      {
        "id": "calvin-harris",
        "name": "Calvin Harris",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "peggy-gou",
    "name": "Peggy Gou",
    "category": "dj",
    "genre": "House",
    "members": [
      {
        "id": "peggy-gou",
        "name": "Peggy Gou",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "fred-again",
    "name": "Fred again..",
    "category": "dj",
    "genre": "UK electronic",
    "members": [
      {
        "id": "fred-again",
        "name": "Fred again..",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "skrillex",
    "name": "Skrillex",
    "category": "dj",
    "genre": "Dubstep / bass",
    "members": [
      {
        "id": "skrillex",
        "name": "Skrillex",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  },
  {
    "id": "marshmello",
    "name": "Marshmello",
    "category": "dj",
    "genre": "Future bass / EDM",
    "members": [
      {
        "id": "marshmello",
        "name": "Marshmello",
        "stageRole": "DJ / electronic performer",
        "deceased": false,
        "assetStatus": "pending"
      }
    ],
    "supportingUnits": []
  }
];

export const actCategoryCounts = {
  rock: acts.filter((act) => act.category === "rock").length,
  rap: acts.filter((act) => act.category === "rap").length,
  dj: acts.filter((act) => act.category === "dj").length
};

export const namedPerformerCount = acts.reduce((total, act) => total + act.members.length, 0);

export function getAct(id: string): ActConfig | undefined {
  return acts.find((act) => act.id === id);
}

export function getActsByCategory(category: ActCategory): ActConfig[] {
  return acts.filter((act) => act.category === category);
}
