# Experience card check, final rules, 2026-11-29

Code as in pull request 75 (commit a6da5b1). 23 US cities used in no earlier test, all 20 activities, budget $100 to $250, adult recipient. 460 pairs: 57 cards, 394 with nothing suitable, 9 not completed because a call timed out.

Rule fixed before the run: every card is scored; right means the named activity is the main thing, it happens within about 40 miles and it is a sensible present; pass is 96% or better.

**Result: 55 of 57 right (96.5%). Pass.** Counting the one borderline card as wrong gives 94.7%, a fail. The first 50 cards scored 48 of 50. No gift cards or wrong-state results.

Verdicts are Claude's, from titles and descriptions. No listing page was opened. Links have no affiliate tracking.

| # | City | Promised | Listing | Verdict |
|---|---|---|---|---|
| 1 | Fort Lauderdale, FL | Walking tour | [Fort Lauderdale Walking Food Tour with 5 Locals Favorites Dishes](https://www.viator.com/tours/Fort-Lauderdale/Fort-Lauderdale-Authentic-Walking-Food-Tour-with-5-Dishes/d660-7812P332) | Right |
| 2 | Fort Lauderdale, FL | Sunset cruise | [Sea Rocket Sunset & Intracoastal Cruise in Fort Lauderdale, FL](https://www.viator.com/tours/Fort-Lauderdale/Sea-Rocket-Sunset-Cruise-in-Fort-Lauderdale/d660-270280P54) | Right |
| 3 | Fort Lauderdale, FL | Kayaking | [Seven Isles of Fort Lauderdale Kayak Tour](https://www.viator.com/tours/Fort-Lauderdale/Seven-Isles-of-Fort-Lauderdale-Kayak-Tour/d660-169688P1) | Right |
| 4 | Fort Lauderdale, FL | Escape room | [The Escape Game Sunrise: 60-Minute Adventures at Sawgrass Mills](https://www.viator.com/tours/Fort-Lauderdale/The-Escape-Game-in-Sawgrass-Mills-60-Minute-Adventures/d660-454008P1) | Right |
| 5 | Oklahoma City, OK | Food tour | [Plaza District Food Tour Taste Oklahoma City Culinary Gems](https://www.viator.com/tours/Oklahoma-City/Plaza-District-Food-Tour-Taste-Oklahoma-Citys-Culinary-Gems/d28077-5572873P9) | Right |
| 6 | Providence, RI | Food tour | [Providence Food and History Walking Tour New England Classics](https://www.viator.com/tours/Providence/Fox-Point-Food-and-History-Tour-Taste-of-Providence-Classics/d22849-5673663P4) | Right |
| 7 | Providence, RI | Walking tour | [Haunted History Walking Tour of Providence](https://www.viator.com/tours/Providence/Providence-Ghost-Tour/d22849-438652P1) | Right |
| 8 | Buffalo, NY | Food tour | [The Wing Ride: The Hidden History of Chicken Wings Food Tour](https://www.viator.com/tours/Buffalo/Wings-Beer-and-More-Bike-Tour/d23066-113275P5) | Right |
| 9 | Birmingham, AL | Walking tour | [The Birmingham Ghost Walk - Hotels Churches and Riots Tour](https://www.viator.com/tours/Birmingham/The-Birmingham-Ghost-Walk-Hotels-Churches-and-Riots/d34184-86381P1) | Right |
| 10 | Birmingham, AL | Escape room | [Birmingham Escape Game at The Summit](https://www.viator.com/tours/Birmingham/The-Escape-Game-Birmingham-at-The-Summit/d34184-5637230P1) | Right |
| 11 | Boise, ID | Wine tasting | [Boise River Urban Wine Walk: Sip & Stroll Through Urban Wineries](https://www.viator.com/tours/Boise/Boise-River-Wine-Walk-Sip-and-Stroll-Through-Urban-Wineries/d32778-36157P9) | Right |
| 12 | Reno, NV | Walking tour | [Downtown Historical Walking Tour Discover Reno's Rich History](https://www.viator.com/tours/Reno/Downtown-Historical-Walking-Tour-Discover-Renos-Rich-History/d23010-5670336P2) | Right |
| 13 | Raleigh, NC | Walking tour | [Raleigh Historian-Guided Downtown Walking Tour](https://www.viator.com/tours/Raleigh/Raleigh-Historian-Guided-Downtown-Walking-Tour/d33621-424923P2) | Right |
| 14 | Colorado Springs, CO | Brewery tour | [Downtown Colorado Springs Brewery & Burgers Tour](https://www.viator.com/tours/Colorado-Springs/Downtown-Colorado-Springs-Brewery-Tour/d22201-176681P4) | Right |
| 15 | Colorado Springs, CO | Food tour | [Classic Food Tour in Colorado Springs](https://www.viator.com/tours/Colorado-Springs/The-Original-Colorado-Springs-Food-Tour/d22201-176681P1) | Right |
| 16 | Colorado Springs, CO | Walking tour | [Colorado Springs - Guided Walking Ghost / History Tour](https://www.viator.com/tours/Colorado-Springs/Colorado-Springs-Walking-Ghost-History-Tour/d22201-331406P1) | Right |
| 17 | Santa Barbara, CA | Wine tasting | [Small-Group Wine Tour in Santa Barbara to Exclusive Vineyards](https://www.viator.com/tours/Santa-Barbara/Small-Group-Private-Winemaker-Tour/d4372-88374P5) | Right |
| 18 | Santa Barbara, CA | Food tour | [The ORIGINAL Downtown Santa Barbara Walking Food & Drink Tour](https://www.viator.com/tours/Santa-Barbara/Downtown-Santa-Barbara-Food-Tour/d4372-7606P1) | Right |
| 19 | Santa Barbara, CA | Walking tour | [Santa Barbara Funk Zone Historical Walking Food & Drinks Tour](https://www.viator.com/tours/Santa-Barbara/Santa-Barbara-Wine-Tour-Funk-Zone-and-Exclusive-Oceanside-Stop/d4372-443850P7) | Right |
| 20 | Santa Barbara, CA | Sunset cruise | [Santa Barbara Sunset Cruise on Yacht](https://www.viator.com/tours/Santa-Barbara/Santa-Barbara-Sunset-Cruise-on-Yacht-with-Full-Bar/d4372-447486P10) | Right |
| 21 | Santa Barbara, CA | Kayaking | [Kayak Tour of Santa Barbara with Experienced Guide](https://www.viator.com/tours/Santa-Barbara/Private-Kayak-Tour-of-Santa-Barbara/d4372-5753KAYAK) | Right |
| 22 | Santa Barbara, CA | Pottery class | [2- Hour Pottery Workshop and Studio Tour in Ojai](https://www.viator.com/tours/Santa-Barbara/Play-with-Clay-at-Firestick-Pottery/d4372-129276P1) | Right |
| 23 | Palm Springs, CA | Food tour | [Walking Food Tour in Palm Springs Center with Expert Guide](https://www.viator.com/tours/Palm-Springs/Walking-food-tour-in-Palm-Springs-center-with-expert-guide/d648-5649592P2) | Right |
| 24 | Palm Springs, CA | Walking tour | [Walking Palm Springs "Twin Palms" Private Tour](https://www.viator.com/tours/Palm-Springs/Walking-Palm-Springs-Twin-Palms-Neighborhood-Private-Tour/d648-247788P10) | Right |
| 25 | Palm Springs, CA | Guided hike | [Palm Springs Hike to an Oasis and Amazing Desert Views](https://www.viator.com/tours/Palm-Springs/Springtime-Hike-In-Beautiful-Palm-Springs-California/d648-138042P1) | Right |
| 26 | Palm Springs, CA | Rock climbing | [Beginner Group Rock Climbing in Joshua Tree National Park](https://www.viator.com/tours/Palm-Springs/Beginner-Group-Rock-Climbing-in-Joshua-Tree-National-Park/d648-121485P1) | Right |
| 27 | Palm Springs, CA | Escape room | [Bank Heist Escape Room Game for Private Group](https://www.viator.com/tours/Palm-Springs/Bank-Heist-Escape-Room-Game-for-Private-Group/d648-64818P10) | Right |
| 28 | St Augustine, FL | Wine tasting | [Mobile Wine Tasting and Food Pairing Tour St. Augustine](https://www.viator.com/tours/St-Augustine/Mobile-Wine-Tasting-and-Food-Pairing-Tour-St-Augustine/d823-469009P2) | Right |
| 29 | St Augustine, FL | Cooking class | [Cooking Class/Dinner W/ Celebrity French Chef OR Private Chef Ser](https://www.viator.com/tours/St-Augustine/Celebrity-Chef-AlexG-French-Cooking-Classes/d823-354862P1) | Right |
| 30 | St Augustine, FL | Food tour | [St. Augustine Historical FOOD Tour on Electric Cart with Pick Up](https://www.viator.com/tours/St-Augustine/St-Augustine-Food-Tour-on-Premium-Electric-Cart-with-PiCk-Up/d823-481510P9) | Right |
| 31 | St Augustine, FL | Walking tour | [History Walking Tour in St. Augustine](https://www.viator.com/tours/St-Augustine/St-Augustine-History-Tour/d823-218787P4) | Right |
| 32 | St Augustine, FL | Sunset cruise | [St. Augustine Live Music Sail with Drinks & Sunset Option](https://www.viator.com/tours/St-Augustine/Live-Music-Sunset-Sail-with-Drinks-and-Appetizers/d823-5497494P2) | Right |
| 33 | St Augustine, FL | Kayaking | [Dolphin, Manatee and Sea Turtle Kayak Adventure in St. Augustine](https://www.viator.com/tours/St-Augustine/Dolphin-and-Manatee-Kayak-Adventure-Tour-of-St-Augustine/d823-39750P19) | Right |
| 34 | St Augustine, FL | Live music | [St. Augustine Live Music Sail with Drinks & Sunset Option](https://www.viator.com/tours/St-Augustine/Live-Music-Sunset-Sail-with-Drinks-and-Appetizers/d823-5497494P2) | Wrong: a sail with musicians offered as a live music show (also used as the sunset cruise card) |
| 35 | Knoxville, TN | Food tour | [Knoxville Sweet Treats Food Tour: Beignets, Chocolates, & More](https://www.viator.com/tours/Knoxville/Knoxville-Sweet-Treats-Tour-Beignets-Biscuits-and-More/d32982-15064P61) | Right |
| 36 | Chattanooga, TN | Wine tasting | [Chattanooga Wine Tasting with Art Sightseeing Tour](https://www.viator.com/tours/Chattanooga/Chattanooga-Wine-and-Art-Sightseeing-Tour/d27404-5571170P3) | Right, borderline: wine tasting shares the tour with art sightseeing |
| 37 | Chattanooga, TN | Cocktail class | [Cocktails and Conversations: Chattanooga Cocktail Making Class](https://www.viator.com/tours/Chattanooga/Electric-Bike-Food-Tour/d27404-238342P3) | Right |
| 38 | Chattanooga, TN | Food tour | [Downtown Chattanooga Food Tour](https://www.viator.com/tours/Chattanooga/2-Hour-Food-Tour-in-Chattanoogas-Beautiful-West-Village/d27404-238342P1) | Right |
| 39 | Chattanooga, TN | Walking tour | [Murder & Mayhem Haunted History Walking Tour](https://www.viator.com/tours/Chattanooga/Murder-and-Mayhem-Haunted-History-Tour/d27404-24909P3) | Right |
| 40 | Chattanooga, TN | Kayaking | [Nickajack Bat Cave Kayak Tour with Chattanooga Guided Adventures](https://www.viator.com/tours/Chattanooga/Nickajack-Bat-Cave-Kayak-Tour-with-Chattanooga-Guided-Adventures/d27404-310725P4) | Right |
| 41 | Chattanooga, TN | Escape room | [Saving Christmas Escape Room in Chattanooga](https://www.viator.com/tours/Chattanooga/Saving-Christmas/d27404-196858P4) | Right |
| 42 | Scottsdale, AZ | Cooking class | [Guided French Crêpes Cooking Class in Scottsdale](https://www.viator.com/tours/Scottsdale/Awesome-French-Crepes-Cooking-Class/d38685-207666P2) | Wrong: will not book for one person, stated only in the description |
| 43 | Scottsdale, AZ | Brewery tour | [Scottsdale Brew Tour: 12 Beer Tasters & VIP Access at 3 Breweries](https://www.viator.com/tours/Scottsdale/The-Sip-of-Phoenix-Brew-Tour/d38685-408303P2) | Right |
| 44 | Scottsdale, AZ | Food tour | [Scottsdale's Original Food Tour](https://www.viator.com/tours/Scottsdale/Arizona-Food-Tours-A-Taste-of-Old-Town-Scottsdale/d38685-74898P1) | Right |
| 45 | Scottsdale, AZ | Kayaking | [Kayaking Red Mountain Paddle on the Lower Salt River](https://www.viator.com/tours/Scottsdale/Red-Mountain-Paddle/d38685-67701P11) | Right |
| 46 | Scottsdale, AZ | Guided hike | [1-2 Hour Sonoran Desert Private Guided Hiking Tour](https://www.viator.com/tours/Scottsdale/1-5-Hour-Jewel-of-the-Creek-Guided-Hiking-Tour/d38685-297622P6) | Right |
| 47 | Madison, WI | Food tour | [Madison Sweet Treats Food Tour: Donuts, Sweet Treats, & More](https://www.viator.com/tours/Madison/Madison-Sweet-Treats-Tour-Donuts-Pastries-Coffee-and-More/d24146-15064P64) | Right |
| 48 | Sarasota, FL | Food tour | [Taste of Downtown Sarasota : Local Food, History & Culture Tour](https://www.viator.com/tours/Sarasota/Taste-of-Downtown-Sarasota/d25738-140784P2) | Right |
| 49 | Sarasota, FL | Kayaking | [Sarasota Guided Mangrove Tunnel Kayak Tour](https://www.viator.com/tours/Sarasota/Mangrove-Tunnel-Kayak-Tour/d25738-108117P1) | Right |
| 50 | Naples, FL | Cooking class | [Traditional Greek Cooking Class in Naples Florida](https://www.viator.com/tours/Naples/Private-Traditional-Italian-Cooking-Class-in-Central-Milan/d22381-7626P624) | Right |
| 51 | Naples, FL | Sunset cruise | [Sightseeing and Sunset Catamaran Sailing Excursion](https://www.viator.com/tours/Naples/Sunset-and-Sightseeing-Day-Sail/d22381-188339P2) | Right |
| 52 | Naples, FL | Kayaking | [Marco Island and Naples Pedal or Paddle Kayak Tour](https://www.viator.com/tours/Naples/Mangrove-Eco-Tour-Half-Day/d22381-263397P1) | Right |
| 53 | Greenville, SC | Food tour | [The Greenville Sampler, a 2 Hour Food Tour](https://www.viator.com/tours/Greenville/Crossed-Roads-Greenville-Sampler-2-Hour-Food-Tour/d24778-5611992P20) | Right |
| 54 | Greenville, SC | Walking tour | [The 1-Hour Greenville History and More Walking Tour](https://www.viator.com/tours/Greenville/The-2-Hour-Crossed-Roads-Customized-Walking-Tour/d24778-5611992P1) | Right |
| 55 | Fort Myers, FL | Walking tour | [Haunted History of Fort Myers Walking Tour](https://www.viator.com/tours/Fort-Myers/Haunted-History-of-Fort-Myers-Walking-Tour/d5196-36657P4) | Right |
| 56 | Fort Myers, FL | Sunset cruise | [Southwest Florida Sunset Sail](https://www.viator.com/tours/Fort-Myers/Sunset-Sail/d5196-246000P1) | Right |
| 57 | Fort Myers, FL | Kayaking | [2.5hr shelling and dolphin kayak tour](https://www.viator.com/tours/Fort-Myers/2-5-Hr-Guided-Group-Kayak-Tour-on-Big-Hickory-Island-Island-Breeze-Kayak-Tours/d5196-321041P4) | Right |

## Cards by city

Fort Lauderdale, FL 4, Oklahoma City, OK 1, Providence, RI 2, Buffalo, NY 1, Birmingham, AL 2, Boise, ID 1, Reno, NV 1, Raleigh, NC 1, Colorado Springs, CO 3, Santa Barbara, CA 6, Palm Springs, CA 5, St Augustine, FL 7, Knoxville, TN 1, Chattanooga, TN 6, Omaha, NE 0, Grand Rapids, MI 0, Scottsdale, AZ 5, Madison, WI 1, Sarasota, FL 2, Virginia Beach, VA 0, Naples, FL 3, Greenville, SC 2, Fort Myers, FL 3
