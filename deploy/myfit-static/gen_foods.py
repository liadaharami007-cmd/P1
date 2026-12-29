# Builds the built-in food table from USDA FoodData Central (SR Legacy / Foundation). Each row keeps its fdcId.
import json, re, time, urllib.parse, urllib.request, urllib.error, sys
# (he names, state or None, query, must-include words, must-exclude words)
SPEC = [
 (['אורז בסמטי','בסמטי','אורז לבן','אורז יסמין','אורז'],'cooked','rice white long-grain regular cooked',['white','long-grain','cooked'],['parboiled','instant','glutinous']),
 (['אורז בסמטי','בסמטי','אורז לבן','אורז יסמין','אורז'],'raw','rice white long-grain regular raw',['white','long-grain','raw'],['parboiled','instant']),
 (['אורז מלא'],'cooked','rice brown long-grain cooked',['brown','cooked'],['parboiled']),
 (['אורז מלא'],'raw','rice brown long-grain raw',['brown','raw'],[]),
 (['חזה עוף','חזה של עוף','עוף'],'roasted','chicken broilers breast meat only cooked roasted',['breast','meat only','roasted'],['skin','rotisserie']),
 (['חזה עוף','חזה של עוף','עוף'],'cooked','chicken broilers breast meat only cooked stewed',['breast','meat only','stewed'],['skin']),
 (['חזה עוף','חזה של עוף','עוף'],'fried','chicken broilers breast meat only cooked fried',['breast','meat only','fried'],['skin','batter','flour']),
 (['חזה עוף','חזה של עוף','עוף'],'raw','chicken broilers or fryers breast meat only raw',['chicken','breast','skinless','raw'],[]),
 (['שניצל'],'fried','chicken breast meat and skin fried batter',['breast','batter'],[]),
 (['פרגית','ירך עוף'],'roasted','chicken broilers thigh meat only cooked roasted',['thigh','meat only','roasted'],['skin']),
 (['פרגית','ירך עוף'],'raw','chicken broilers thigh meat only raw',['thigh','meat only','raw'],['skin']),
 (['חזה הודו','הודו'],'roasted','turkey breast meat only cooked roasted',['turkey','breast','roasted'],['skin','deli']),
 (['בשר טחון','בקר טחון'],'cooked','beef ground 85% lean meat 15% fat cooked pan-broiled',['85%','pan-broiled'],[]),
 (['בשר טחון','בקר טחון'],'raw','beef ground 85% lean meat 15% fat raw',['beef','85%','raw'],['australian','grass']),
 (['סטייק','אנטריקוט'],'roasted','beef rib eye steak lean and fat cooked grilled',['rib','grilled'],[]),
 (['סלמון'],'roasted','fish salmon atlantic farmed cooked dry heat',['salmon','atlantic','farmed','cooked'],[]),
 (['סלמון'],'raw','fish salmon atlantic farmed raw',['salmon','atlantic','farmed','raw'],[]),
 (['אמנון','טילפיה'],'roasted','fish tilapia cooked dry heat',['tilapia','cooked'],[]),
 (['טונה במים','טונה'],None,'fish tuna light canned in water drained solids',['tuna','light','water'],[]),
 (['טונה בשמן'],None,'fish tuna light canned in oil drained solids',['tuna','light','oil'],[]),
 (['ביצה קשה','ביצים קשות'],None,'egg whole cooked hard-boiled',['egg','hard-boiled'],[]),
 (['חביתה','ביצה מקושקשת'],None,'egg whole cooked scrambled',['egg','scrambled'],[]),
 (['ביצה מטוגנת','עין'],None,'egg whole cooked fried',['egg','fried'],[]),
 (['ביצים','ביצה'],None,'egg whole raw fresh',['egg','whole','raw','fresh'],['frozen','dried']),
 (['חלבון ביצה'],None,'egg white raw fresh',['egg','white','raw'],['dried']),
 (['פסטה','ספגטי','מקרוני','פתיתים'],'cooked','pasta cooked enriched without added salt',['pasta','cooked','enriched'],['whole-wheat','fresh','spinach','corn']),
 (['פסטה','ספגטי','מקרוני','פתיתים'],'raw','pasta dry enriched',['pasta','dry','enriched'],['whole-wheat','spinach','corn']),
 (['קוסקוס'],'cooked','couscous cooked',['couscous','cooked'],[]),
 (['קינואה'],'cooked','quinoa cooked',['quinoa','cooked'],[]),
 (['בורגול'],'cooked','bulgur cooked',['bulgur','cooked'],[]),
 (['שיבולת שועל','קוואקר','דייסת קוואקר'],'raw','cereals oats regular and quick not fortified dry',['oats','regular and quick','dry'],['instant']),
 (['שיבולת שועל','קוואקר','דייסת קוואקר'],'cooked','cereals oats regular and quick not fortified cooked with water without salt',['oats','cooked with water'],['with salt','instant']),
 (['תפוח אדמה','תפוחי אדמה'],'cooked','potatoes boiled cooked in skin flesh without salt',['potatoes','boiled'],['with salt']),
 (['תפוח אדמה','תפוחי אדמה'],'roasted','potatoes baked flesh and skin without salt',['potatoes','baked','flesh and skin'],['with salt']),
 (["צ'יפס",'צ׳יפס'],'fried','potatoes french fried frozen home-prepared heated in oven',['french fried'],[]),
 (['בטטה'],'roasted','sweet potato cooked baked in skin flesh without salt',['sweet potato','baked'],['with salt']),
 (['עדשים'],'cooked','lentils mature seeds cooked boiled without salt',['lentils','boiled'],['with salt']),
 (['חומוס גרגירים','גרגרי חומוס'],'cooked','chickpeas garbanzo beans mature seeds cooked boiled without salt',['chickpeas','boiled'],['with salt']),
 (['שעועית'],'cooked','beans kidney red mature seeds cooked boiled without salt',['kidney','boiled'],['with salt']),
 (['טופו'],None,'tofu firm prepared with calcium sulfate',['tofu','firm'],[]),
 (['לחם מלא'],None,'bread whole-wheat commercially prepared',['bread','whole-wheat','commercially'],['toasted']),
 (['לחם','לחם לבן','לחמניה'],None,'bread white commercially prepared',['bread','white','commercially'],['toasted','low']),
 (['פיתה'],None,'bread pita white enriched',['pita','white'],[]),
 (['טורטייה','טורטיה','לאפה'],None,'tortillas ready-to-bake or -fry flour',['tortillas','flour'],[]),
 (["קוטג'",'קוטג','גבינת קוטג'],None,'cheese cottage lowfat 2% milkfat',['cottage','2%'],[]),
 (['יוגורט יווני'],None,'yogurt greek plain nonfat',['greek','plain','nonfat'],[]),
 (['יוגורט'],None,'yogurt plain whole milk',['yogurt','plain','whole milk'],[]),
 (['חלב','חלב 3%'],None,'milk whole 3.25% milkfat with added vitamin d',['milk','3.25%'],['dry','canned']),
 (['גבינה צהובה'],None,'cheese gouda',['gouda'],[]),
 (['מוצרלה'],None,'cheese mozzarella whole milk',['mozzarella','whole milk'],['low']),
 (['גבינה בולגרית','פטה'],None,'cheese feta',['feta'],[]),
 (['פרמזן'],None,'cheese parmesan hard',['parmesan','hard'],[]),
 (['גבינת שמנת','קרם צ\'יז'],None,'cheese cream',['cream'],['low','fat free']),
 (['חמאה'],None,'butter salted',['butter','salted'],['whipped']),
 (['טחינה'],None,'seeds sesame butter tahini from roasted and toasted kernels',['tahini'],[]),
 (['חומוס'],None,'hummus commercial',['hummus'],[]),
 (['שמן זית'],None,'oil olive salad or cooking',['olive'],[]),
 (['שמן קנולה','שמן'],None,'oil canola',['canola'],[]),
 (['מיונז'],None,'salad dressing mayonnaise regular',['mayonnaise','regular'],['light']),
 (['חמאת בוטנים'],None,'peanut butter smooth style without salt',['peanut butter','smooth'],[]),
 (['שקדים'],None,'nuts almonds',['almonds'],['blanched','oil','dry roasted','butter','paste']),
 (['אגוזי מלך'],None,'nuts walnuts english',['walnuts','english'],[]),
 (['קשיו'],None,'nuts cashew nuts raw',['cashew','raw'],[]),
 (['בוטנים'],None,'peanuts all types dry-roasted without salt',['peanuts','dry-roasted'],['with salt']),
 (['אבוקדו'],None,'avocados raw all commercial varieties',['avocados','raw'],[]),
 (['בננה'],None,'bananas raw',['bananas','raw'],[]),
 (['תפוח','תפוח עץ'],None,'apples raw with skin includes foods for usda',['apples','raw','with skin'],['fuji','gala','granny','honeycrisp','red delicious','golden']),
 (['תפוז'],None,'oranges raw all commercial varieties',['oranges','raw'],[]),
 (['ענבים'],None,'grapes red or green european type raw',['grapes','raw'],[]),
 (['תות','תותים'],None,'strawberries raw',['strawberries','raw'],[]),
 (['אבטיח'],None,'watermelon raw',['watermelon','raw'],[]),
 (['מלון'],None,'melons cantaloupe raw',['cantaloupe','raw'],[]),
 (['מנגו'],None,'mangos raw',['mangos','raw'],[]),
 (['תמרים','תמר'],None,'dates medjool',['medjool'],[]),
 (['עגבנייה','עגבניה','עגבניות'],None,'tomatoes red ripe raw year round average',['tomatoes','red','raw'],['green','canned']),
 (['מלפפון','מלפפונים'],None,'cucumber with peel raw',['cucumber','with peel','raw'],[]),
 (['גזר'],None,'carrots raw',['carrots','raw'],['baby']),
 (['פלפל'],None,'peppers sweet red raw',['peppers','sweet','red','raw'],[]),
 (['חסה'],None,'lettuce cos or romaine raw',['romaine','raw'],[]),
 (['בצל'],None,'onions raw',['onions','raw'],['spring','dehydrated','sweet']),
 (['ברוקולי'],'cooked','broccoli cooked boiled drained without salt',['broccoli','boiled'],['with salt']),
 (['ברוקולי'],'raw','broccoli raw',['broccoli','raw'],['chinese']),
 (['תירס'],None,'corn sweet yellow canned whole kernel drained solids',['corn','sweet','yellow','canned','drained'],[]),
 (['דבש'],None,'honey',['honey'],[]),
 (['סוכר'],None,'sugars granulated',['granulated'],[]),
 (['שוקולד מריר'],None,'chocolate dark 70-85% cacao solids',['dark','70-85%'],[]),
 (['שוקולד','שוקולד חלב'],None,'candies milk chocolate',['milk chocolate'],['almonds','rice','coated']),
 (['קורנפלקס'],None,'cereals ready-to-eat kellogg corn flakes',['corn flakes'],['frosted']),
 (['גרנולה'],None,'cereals ready-to-eat granola homemade',['granola'],[]),
 (['אבקת חלבון','חלבון מי גבינה'],None,'beverages whey protein powder isolate',['whey','protein'],[]),
 (['צימוקים'],None,'raisins seedless',['raisins','seedless'],['golden']),

 # ---- v5: הרחבה
 (['כנפיים','כנפי עוף'],'roasted','chicken broilers wing meat and skin cooked roasted',['wing','meat and skin','roasted'],[]),
 (['כנפיים','כנפי עוף'],'fried','chicken broilers wing meat and skin cooked fried flour',['wing','meat and skin','fried'],['batter']),
 (['שוק עוף','שוקיים','כרעיים'],'roasted','chicken broilers drumstick meat only cooked roasted',['drumstick','meat only','roasted'],[]),
 (['עוף שלם','עוף בתנור','עוף עם עור'],'roasted','chicken broilers or fryers meat and skin cooked roasted',['meat and skin','roasted'],['wing','breast','thigh','drumstick','leg','back','neck','light','dark']),
 (['כבד עוף'],'cooked','chicken liver all classes cooked simmered',['liver','simmered'],[]),
 (['כבד עוף'],'fried','chicken liver all classes cooked pan-fried',['liver','pan-fried'],[]),
 (['הודו טחון'],'cooked','turkey ground cooked',['turkey','ground','cooked'],['93%','85%','fat free']),
 (['פסטרמה','פסטרמה הודו','נקניק הודו'],None,'turkey breast low salt prepackaged or deli luncheon meat',['turkey','breast','luncheon'],[]),
 (['נקניקיה','נקניקיות'],None,'frankfurter beef unheated',['frankfurter','beef','unheated'],['low']),
 (['סלמי'],None,'salami cooked beef',['salami','beef'],['turkey']),
 (['בשר בקר','בקר','סטייק סינטה'],'roasted','beef top sirloin steak separable lean only trimmed to 1/8 fat all grades cooked broiled',['top sirloin','lean only','broiled'],[]),
 (['פילה בקר'],'roasted','beef tenderloin steak separable lean only trimmed to 1/8 fat all grades cooked broiled',['tenderloin','lean only','broiled'],[]),
 (['צלי בקר','בקר בבישול','גולש'],'cooked','beef chuck arm pot roast separable lean only trimmed to 1/8 fat all grades cooked braised',['chuck','arm','lean only','braised'],[]),
 (['קבב','קציצות','המבורגר ביתי','קציצה'],'roasted','beef ground 80% lean meat 20% fat patty cooked broiled',['80%','broiled'],[]),
 (['בשר טחון רזה','טחון 5%'],'cooked','beef ground 95% lean meat 5% fat crumbles cooked pan-browned',['95%','pan-browned'],[]),
 (['כבש','טלה'],'roasted','lamb domestic leg whole shank and sirloin separable lean only trimmed to 1/4 fat choice cooked roasted',['lamb','leg','lean only','roasted'],['new zealand','australian']),
 (['כבד בקר'],'fried','beef variety meats and by-products liver cooked pan-fried',['liver','pan-fried'],[]),
 (['שרימפס'],'cooked','crustaceans shrimp cooked',['shrimp','cooked'],['breaded']),
 (['בקלה','קוד'],'roasted','fish cod atlantic cooked dry heat',['cod','atlantic','cooked'],[]),
 (['סרדינים'],None,'fish sardine atlantic canned in oil drained solids with bone',['sardine','oil'],[]),
 (['מקרל'],'roasted','fish mackerel atlantic cooked dry heat',['mackerel','atlantic','cooked'],[]),
 (['לברק','דניס','לוקוס','דג לבן'],'roasted','fish sea bass mixed species cooked dry heat',['sea bass','cooked'],[]),
 (['פורל','טרוטה'],'roasted','fish trout rainbow farmed cooked dry heat',['trout','rainbow','farmed','cooked'],[]),
 (['טונה טרייה','סטייק טונה'],'roasted','fish tuna fresh yellowfin cooked dry heat',['yellowfin','cooked'],[]),
 (['סלמון מעושן','לקס'],None,'fish salmon chinook smoked',['salmon','smoked'],[]),
 (['חלב 1%','חלב דל שומן'],None,'milk lowfat fluid 1% milkfat with added vitamin a and vitamin d',['milk','1%'],['chocolate','dry','buttermilk']),
 (['חלב סויה'],None,'soymilk original and vanilla unfortified',['soymilk'],['chocolate','light']),
 (['חלב שקדים'],None,'beverages almond milk unsweetened shelf stable',['almond','unsweetened'],['chocolate']),
 (['שמנת מתוקה'],None,'cream fluid heavy whipping',['heavy whipping'],[]),
 (['שמנת חמוצה'],None,'cream sour cultured',['sour','cultured'],['reduced','light']),
 (['ריקוטה'],None,'cheese ricotta part skim milk',['ricotta','part skim'],[]),
 (['גבינת עיזים'],None,'cheese goat soft type',['goat','soft'],[]),
 (['אורז פרסי','אורז עגול','אורז לסושי','אורז קצר'],'cooked','rice white short-grain cooked',['white','short-grain','cooked'],['glutinous']),
 (['פסטה מלאה'],'cooked','pasta whole-wheat cooked',['whole-wheat','cooked'],[]),
 (['נודלס','אטריות'],'cooked','noodles egg cooked enriched',['noodles','egg','cooked','enriched'],['spinach','added salt']),
 (['אטריות אורז','נודלס אורז'],'cooked','rice noodles cooked',['rice noodles','cooked'],[]),
 (['כוסמת'],'cooked','buckwheat groats roasted cooked',['buckwheat','cooked'],[]),
 (['גריסים','שעורה'],'cooked','barley pearled cooked',['barley','pearled','cooked'],[]),
 (['בייגל'],None,'bagels plain enriched with calcium propionate includes onion poppy sesame',['bagels','plain'],['toasted','cinnamon']),
 (['קרואסון'],None,'croissants butter',['croissants','butter'],[]),
 (['קרקר','קרקרים'],None,'crackers saltines',['saltines'],['low','unsalted','whole']),
 (['פריכיות','פריכיות אורז'],None,'snacks rice cakes brown rice plain unsalted',['rice cakes','brown rice','plain'],[]),
 (['לחם שיפון'],None,'bread rye',['bread','rye'],['toasted','reduced']),
 (['טוסט','לחם קלוי'],None,'bread white commercially prepared toasted',['bread','white','toasted'],['low']),
 (['לחמניית המבורגר','לחמניית נקניקיה'],None,'rolls hamburger or hotdog plain',['hamburger','plain'],['reduced','mixed']),
 (['פיצה'],None,'pizza cheese topping regular crust frozen cooked',['pizza','cheese','regular crust'],[]),
 (['פופקורן'],None,'snacks popcorn air-popped',['popcorn','air-popped'],[]),
 (['קמח'],None,'wheat flour white all-purpose enriched bleached',['flour','white','all-purpose','enriched'],['self','unenriched','calcium']),
 (['פנקייק','פנקייקים'],None,'pancakes plain prepared from recipe',['pancakes','plain','recipe'],[]),
 (['וופל','ופל בלגי'],None,'waffles plain prepared from recipe',['waffles','plain','recipe'],[]),
 (['אפונה'],'cooked','peas green frozen cooked boiled drained without salt',['peas','green','boiled'],['with salt']),
 (['אדממה'],None,'edamame frozen prepared',['edamame','prepared'],[]),
 (['שעועית לבנה'],'cooked','beans white mature seeds cooked boiled without salt',['white','boiled'],['with salt']),
 (['שעועית ירוקה'],'cooked','beans snap green cooked boiled drained without salt',['snap','green','boiled'],['with salt']),
 (['פול'],'cooked','broadbeans fava beans mature seeds cooked boiled without salt',['fava','boiled'],['with salt']),
 (['פלאפל'],None,'falafel home-prepared',['falafel'],[]),
 (['כרובית'],'raw','cauliflower raw',['cauliflower','raw'],['green']),
 (['כרובית'],'cooked','cauliflower cooked boiled drained without salt',['cauliflower','boiled'],['with salt']),
 (['קישוא','קישואים','זוקיני'],'raw','squash summer zucchini includes skin raw',['zucchini','raw'],['baby']),
 (['קישוא','קישואים','זוקיני'],'cooked','squash summer zucchini includes skin cooked boiled drained without salt',['zucchini','boiled'],['with salt']),
 (['חציל','חצילים'],'raw','eggplant raw',['eggplant','raw'],[]),
 (['חציל','חצילים'],'cooked','eggplant cooked boiled drained without salt',['eggplant','boiled'],['with salt']),
 (['תרד'],'raw','spinach raw',['spinach','raw'],[]),
 (['תרד'],'cooked','spinach cooked boiled drained without salt',['spinach','boiled'],['with salt']),
 (['פטריות','שמפיניון'],'raw','mushrooms white raw',['mushrooms','white','raw'],[]),
 (['פטריות','שמפיניון'],'cooked','mushrooms white cooked boiled drained without salt',['mushrooms','white','boiled'],['with salt']),
 (['פטריות','שמפיניון'],'fried','mushrooms white stir-fried',['mushrooms','white','stir-fried'],[]),
 (['כרוב'],'raw','cabbage raw',['cabbage','raw'],['red','chinese','savoy','napa']),
 (['כרוב סגול'],'raw','cabbage red raw',['cabbage','red','raw'],[]),
 (['סלק'],'cooked','beets cooked boiled drained',['beets','boiled'],['with salt','greens']),
 (['דלעת'],'cooked','pumpkin cooked boiled drained without salt',['pumpkin','boiled'],['with salt','seeds']),
 (['שום'],None,'garlic raw',['garlic','raw'],[]),
 (['אספרגוס'],'cooked','asparagus cooked boiled drained',['asparagus','boiled'],['with salt']),
 (['תירס בקלח','קלח תירס'],'cooked','corn sweet yellow cooked boiled drained without salt',['corn','sweet','yellow','boiled'],['with salt']),
 (['זיתים'],None,'olives ripe canned small-extra large',['olives','ripe','canned'],['jumbo']),
 (['מלפפון חמוץ','חמוצים'],None,'pickles cucumber dill or kosher dill',['pickles','dill'],['low']),
 (['רוטב עגבניות'],None,'tomato products canned sauce',['tomato','sauce'],['spanish','onion','mushroom','herbs']),
 (['צנונית','צנון'],None,'radishes raw',['radishes','raw'],['oriental','white']),
 (['סלרי'],None,'celery raw',['celery','raw'],[]),
 (['אגס'],None,'pears raw',['pears','raw'],['asian']),
 (['אפרסק'],None,'peaches yellow raw',['peaches','raw'],[]),
 (['שזיף','שזיפים'],None,'plums raw',['plums','raw'],[]),
 (['משמש'],None,'apricots raw',['apricots','raw'],[]),
 (['קיווי'],None,'kiwifruit green raw',['kiwifruit','green','raw'],[]),
 (['אננס'],None,'pineapple raw all varieties',['pineapple','raw'],[]),
 (['אוכמניות'],None,'blueberries raw',['blueberries','raw'],[]),
 (['פטל'],None,'raspberries raw',['raspberries','raw'],[]),
 (['דובדבנים'],None,'cherries sweet raw',['cherries','sweet','raw'],[]),
 (['רימון'],None,'pomegranates raw',['pomegranates','raw'],[]),
 (['תאנה','תאנים'],None,'figs raw',['figs','raw'],[]),
 (['אשכולית'],None,'grapefruit raw pink and red all areas',['grapefruit','raw'],['white']),
 (['קלמנטינה','מנדרינה','קלמנטינות'],None,'tangerines mandarin oranges raw',['tangerines','raw'],[]),
 (['אפרסמון'],None,'persimmons japanese raw',['persimmons','japanese','raw'],[]),
 (['ליצ\'י'],None,'litchis raw',['litchis','raw'],[]),
 (['פפאיה'],None,'papayas raw',['papayas','raw'],[]),
 (['גויאבה'],None,'guavas common raw',['guavas','raw'],[]),
 (['לימון'],None,'lemons raw without peel',['lemons','raw'],[]),
 (['תאנים מיובשות'],None,'figs dried uncooked',['figs','dried'],['stewed']),
 (['משמש מיובש','מישמש מיובש'],None,'apricots dried sulfured uncooked',['apricots','dried'],['stewed']),
 (['חמוציות','חמוציות מיובשות'],None,'cranberries dried sweetened',['cranberries','dried'],[]),
 (['פיסטוקים','פיסטוק'],None,'nuts pistachio nuts dry roasted without salt added',['pistachio','dry roasted'],['with salt']),
 (['אגוזי לוז'],None,'nuts hazelnuts or filberts',['hazelnuts'],['blanched','dry roasted']),
 (['פקאן'],None,'nuts pecans',['pecans'],['dry roasted','oil']),
 (['גרעינים','גרעיני חמנייה'],None,'seeds sunflower seed kernels dry roasted without salt',['sunflower','dry roasted'],['with salt']),
 (['גרעיני דלעת','גרעינים לבנים'],None,'seeds pumpkin and squash seed kernels roasted without salt',['pumpkin','roasted'],['with salt']),
 (['צ\'יה','זרעי צ\'יה'],None,'seeds chia seeds dried',['chia'],[]),
 (['פשתן','זרעי פשתן'],None,'seeds flaxseed',['flaxseed'],[]),
 (['שומשום'],None,'seeds sesame seeds whole dried',['sesame','whole','dried'],[]),
 (['חמאת שקדים'],None,'nuts almond butter plain without salt added',['almond butter'],['with salt']),
 (['קוקוס'],None,'nuts coconut meat dried desiccated not sweetened',['coconut','desiccated','not sweetened'],[]),
 (['שמן חמניות'],None,'oil sunflower linoleic 65%',['sunflower'],[]),
 (['שמן קוקוס'],None,'oil coconut',['coconut'],[]),
 (['מרגרינה'],None,'margarine regular 80% fat composite stick with salt',['margarine','80%'],[]),
 (['קטשופ'],None,'catsup',['catsup'],['low']),
 (['חרדל'],None,'mustard prepared yellow',['mustard','yellow'],[]),
 (['רוטב סויה','סויה'],None,'soy sauce made from soy and wheat shoyu',['soy sauce','shoyu'],['low']),
 (['ריבה'],None,'jams and preserves',['jams and preserves'],['dietetic','no sugar','apricot']),
 (['סירופ מייפל','מייפל'],None,'syrups maple',['maple'],[]),
 (['ממרח שוקולד','נוטלה'],None,'chocolate-flavored hazelnut spread',['hazelnut'],[]),
 (['גלידה'],None,'ice creams vanilla',['ice creams','vanilla'],['light','rich','fat free']),
 (['עוגיות'],None,'cookies chocolate chip commercially prepared regular higher fat',['chocolate chip','commercially','regular','higher fat'],['soft']),
 (['עוגת שוקולד','עוגה'],None,'cake chocolate commercially prepared with chocolate frosting',['cake','chocolate','frosting'],['without']),
 (['סופגניה','דונאט'],None,'doughnuts yeast-leavened glazed enriched includes honey buns',['doughnuts','yeast-leavened','glazed'],[]),
 (['חטיף גרנולה'],None,'snacks granola bars hard plain',['granola bars','hard','plain'],[]),
 (['תפוצ\'יפס','צ\'יפס שקית'],None,'snacks potato chips plain salted',['potato chips','plain','salted'],['reduced','unsalted','light']),
 (['מרשמלו'],None,'candies marshmallows',['marshmallows'],[]),
 (['קולה','קוקה קולה'],None,'beverages carbonated cola regular',['cola','regular'],['caffeine','reduced']),
 (['קולה זירו','דיאט קולה'],None,'beverages carbonated low calorie cola or pepper-type with aspartame contains caffeine',['carbonated','low calorie','cola'],['without caffeine']),
 (['מיץ תפוזים','מיץ תפוז'],None,'orange juice raw',['orange juice','raw'],[]),
 (['מיץ תפוחים'],None,'apple juice canned or bottled unsweetened without added ascorbic acid',['apple juice','unsweetened'],['with added']),
 (['בירה'],None,'alcoholic beverage beer regular all',['beer','regular','all'],[]),
 (['יין','יין אדום'],None,'alcoholic beverage wine table red',['wine','table','red'],[]),
 (['וודקה','ערק','ויסקי'],None,'alcoholic beverage distilled all gin rum vodka whiskey 80 proof',['distilled','80 proof'],[]),
 (['קפה','אספרסו'],None,'beverages coffee brewed prepared with tap water',['coffee','brewed','tap water'],['decaffeinated']),
 (['תה'],None,'beverages tea black brewed prepared with tap water',['tea','black','brewed','tap water'],['decaffeinated']),
 (['משקה אנרגיה','רד בול'],None,'beverages energy drink red bull',['energy drink','red bull'],['sugar free']),
 (['המבורגר','בורגר'],None,'fast foods hamburger single regular patty plain',['hamburger','single','plain'],['double','large']),
 (['נאגטס','שניצלונים'],None,'fast foods chicken tenders',['chicken tenders'],[]),
]

# מוצרים ישראליים: ערכי תווית אמיתיים מ-Open Food Facts (ברקוד נשמר). (שמות, חיפוש, חייב להופיע בשם, מותג מועדף)
OFF_SPEC = [
 (['גבינה לבנה','גבינה לבנה 5%'],'גבינה לבנה 5%','גבינה לבנה','תנובה'),
 (['גבינה לבנה 3%'],'גבינה לבנה 3%','3%','תנובה'),
 (['לבנה'],'לבנה','^לבנה',''),
 (['במבה'],'במבה','במבה','אסם'),
 (['ביסלי'],'ביסלי גריל','ביסלי','אסם'),
 (['קוטג\' 5%','קוטג 5%'],'קוטג 5%','קוטג','תנובה'),
 (['מעדן חלבון','יוגורט חלבון','פרו'],'מעדן חלבון','חלבון',''),
 (['שוקו'],'שוקו','שוקו','תנובה'),
 (['חלבה'],'חלבה','חלבה',''),
 (['שניצל תירס'],'שניצל תירס','שניצל',''),
 (['פתיתים אסם'],'פתיתים','פתיתים','אסם'),
 (['גבינה צהובה 9%','גבינה צהובה רזה'],'גבינה צהובה 9%','9%',''),
 (['גבינת עמק','עמק'],'עמק','עמק','תנובה'),
 (['ופלים'],'ופלים','ופל','מנצ'),
 (['חטיף חלבון'],'חטיף חלבון','חלבון',''),
 (['מילקי'],'מילקי','מילקי','שטראוס'),
 (['דני'],'דני','דני','שטראוס'),
 (['יוגורט ביו','יוגורט 1.5%'],'יוגורט ביו','יוגורט',''),
 (['פיתה מלאה'],'פיתה מלאה','פיתה',''),
 (['לחם אחיד'],'לחם אחיד','אחיד',''),
 (['חומוס צבר'],'חומוס','חומוס','צבר'),
 (['מטבוחה'],'מטבוחה','מטבוחה',''),
 (['קורנפלקס תלמה'],'קורנפלקס','קורנפלקס','תלמה'),
]
def off_search(term):
    url='https://world.openfoodfacts.org/cgi/search.pl?'+urllib.parse.urlencode({'search_terms':term,'search_simple':1,'json':1,'page_size':20,'fields':'code,product_name,brands,nutriments'})
    for i in range(5):
        try:
            req=urllib.request.Request(url,headers={'User-Agent':'myfit-build/1.0'})
            with urllib.request.urlopen(req,timeout=40) as r: return json.load(r).get('products',[])
        except Exception as e: time.sleep(3+i*4); err=e
    print('OFF FAIL',term,err,file=sys.stderr); return []
CACHE=__file__.replace('gen_foods.py','off_cache.json')
def off_rows():
    rows=[]
    try: cache=json.load(open(CACHE))
    except Exception: cache={}
    for names,term,must,brand in OFF_SPEC:
        if not term: continue
        cands=[]
        for pr in off_search(term):
            n=pr.get('nutriments',{}); name=pr.get('product_name') or ''
            vals=[n.get(k) for k in ('energy-kcal_100g','proteins_100g','carbohydrates_100g','fat_100g')]
            if not str(pr.get('code','')).startswith('729') or not re.search(must, name) or any(v is None for v in vals): continue
            try: kc,pt,cb,ft=[float(v) for v in vals]
            except: continue
            if not (0<kc<=900 and pt+cb+ft<=101 and abs(kc-(4*pt+4*cb+9*ft))<=max(40,kc*0.2)): continue
            score=int(bool(brand) and brand in (pr.get('brands') or ''))*2+int(name.strip()==term)
            cands.append((-score,pr['code'],name,pr.get('brands'),{'kcal':round(kc,1),'protein':round(pt,1),'carbs':round(cb,1),'fat':round(ft,1)}))
        if not cands:
            if term in cache: rows.append(cache[term]); print('OFF CACHED',term,file=sys.stderr)
            else: print('OFF MISS',term,file=sys.stderr)
            continue
        cands.sort(key=lambda c:c[0]); _,code,name,br,p=cands[0]
        rows.append({'he':names,'state':None,'en':f"{name}{' · '+br if br else ''}",'off':code,'per100':p}); cache[term]=rows[-1]
        print(f"OFF {names[0]:<14} {p} | {name} | {br} [{code}]")
        time.sleep(1)
    json.dump(cache,open(CACHE,'w'),ensure_ascii=False,indent=0)
    return rows
def search(q):
    q=q.replace('/',' ')
    url='https://api.nal.usda.gov/fdc/v1/foods/search?'+urllib.parse.urlencode({'query':q,'pageSize':40,'dataType':'SR Legacy,Foundation'})
    for i in range(4):
        try:
            with urllib.request.urlopen(url,timeout=30) as r: return json.load(r)['foods']
        except urllib.error.HTTPError as e:
            if e.code==400: print('BAD QUERY',q,file=sys.stderr); return []
            time.sleep(2+i*3); err=e
        except Exception as e: time.sleep(2+i*3); err=e
    print('FAIL',q,err,file=sys.stderr); return []
def per100(f):
    v={}
    for n in f.get('foodNutrients',[]):
        num=str(n.get('nutrientNumber')); val=n.get('value')
        if val is None: continue
        if num in('208',) and 'kcal' not in v and n.get('unitName','').upper()=='KCAL': v['kcal']=val
        if num=='957' and 'kcal' not in v: v['kcal']=val
        if num=='203' and 'protein' not in v: v['protein']=val
        if num=='205' and 'carbs' not in v: v['carbs']=val
        if num=='204' and 'fat' not in v: v['fat']=val
    if 'kcal' not in v or 'protein' not in v: return None
    return {k:round(v.get(k,0),1) for k in('kcal','protein','carbs','fat')}
out=[]; bad=[]
for names,state,q,inc,exc in SPEC:
    fs=search(q); pick=None
    for f in fs:
        d=f['description'].lower()
        if all(w in d for w in inc) and not any(w in d for w in exc):
            p=per100(f)
            if p: pick=(f,p); break
    if not pick: bad.append(q); print('MISS',q, [f['description'] for f in fs[:5]],file=sys.stderr); continue
    f,p=pick
    out.append({'he':names,'state':state,'en':f['description'],'fdc':f['fdcId'],'type':f['dataType'],'per100':p})
    print(f"{names[0]:<14} {state or '-':<8} {p} | {f['description']} [{f['fdcId']} {f['dataType']}]")
    time.sleep(0.15)
out+=off_rows()
js=['// MY FIT — טבלת מזונות מובנית. USDA FoodData Central (SR Legacy / Foundation, מזהה fdc) + מוצרים ישראליים מתוויות יצרן (Open Food Facts, ברקוד off).',
    '// כל הערכים ל-100 גרם. נוצרה ע"י deploy/myfit-static/gen_foods.py — לא להקליד ערכים ידנית.','export const FOODDB = [']
for r in out:
    row={'he':r['he'],'state':r['state'],'en':r['en']}
    if 'fdc' in r: row['fdc']=r['fdc']
    else: row['off']=r['off']
    row['p']=r['per100']; js.append('  '+json.dumps(row,ensure_ascii=False)+',')
js.append('];'); open(sys.argv[1],'w').write('\n'.join(js)+'\n')
print('rows',len(out),'miss',len(bad))
