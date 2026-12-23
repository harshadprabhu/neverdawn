/**
 * Which place on Neverdawn's stage each member of the roster (acts.ts) has: the ids of config/bands.ts, and for the
 * DJs the name of their model in config/spotify.ts. Everyone else on stage is a session player, dancer or band
 * member the roster doesn't name, and keeps the show's own model.
 */
export const SEATS: Record<string, string> = {
  "chester-bennington": "lp-vox", "mike-shinoda": "lp-mc", "brad-delson": "lp-gtr", "dave-farrell": "lp-bass", "rob-bourdon": "lp-drums", "joe-hahn": "lp-dj",
  "dan-reynolds": "id-vox", "wayne-sermon": "id-gtr", "ben-mckee": "id-bass", "andrew-tolman": "id-drums",
  "freddie-mercury": "qn-vox", "brian-may": "qn-gtr", "john-deacon": "qn-bass", "roger-taylor": "qn-drums",
  "chris-martin": "cp-vox", "jonny-buckland": "cp-gtr", "guy-berryman": "cp-bass", "will-champion": "cp-drums",
  "ozzy-osbourne": "bs-vox", "tony-iommi": "bs-gtr", "geezer-butler": "bs-bass", "bill-ward": "bs-drums",
  "brian-johnson": "ac-vox", "angus-young": "ac-lead", "stevie-young": "ac-rhy", "chris-chaney": "ac-bass", "matt-laug": "ac-drums",
  "james-hetfield": "mt-vox", "kirk-hammett": "mt-lead", "robert-trujillo": "mt-bass", "lars-ulrich": "mt-drums",
  "axl-rose": "gr-vox", "slash": "gr-lead", "duff-mckagan": "gr-bass", "richard-fortus": "gr-rhy", "dizzy-reed": "gr-keys", "melissa-reese": "gr-synth", "isaac-carpenter": "gr-drums",
  "dave-grohl": "ff-vox", "chris-shiflett": "ff-gtr", "pat-smear": "ff-gtr2", "nate-mendel": "ff-bass", "rami-jaffee": "ff-keys", "ilan-rubin": "ff-drums",
  "anthony-kiedis": "rh-vox", "john-frusciante": "rh-gtr", "flea": "rh-bass", "chad-smith": "rh-drums",
  "eminem": "em-vox", "mr-porter": "em-hype", "the-alchemist": "em-dj",
  "jay-z": "jz-vox", "timbaland": "jz-keys",
  "kendrick-lamar": "kl-vox",
  "nas": "ns-vox", "dj-green-lantern": "ns-dj",
  "2pac": "tp-vox",
  "the-notorious-big": "bg-vox", "puff-daddy": "bg-puff", "lil-cease": "bg-cease", "dj-big-kap": "bg-dj",
  "lil-wayne": "lw-vox",
  "drake": "dr-vox",
  "snoop-dogg": "sd-vox",
  "nicki-minaj": "nm-vox",
  "50-cent": "fc-vox", "tony-yayo": "fc-hype1", "uncle-murda": "fc-hype2",
  "martin-garrix": "dj-garrix", "david-guetta": "dj-guetta", "tiësto": "dj-tiesto", "armin-van-buuren": "dj-armin", "charlotte-de-witte": "dj-witte", "avicii": "dj-avicii",
  "calvin-harris": "dj-harris", "peggy-gou": "dj-gou", "fred-again": "dj-fred", "skrillex": "dj-skrillex", "marshmello": "dj-mello"
};
