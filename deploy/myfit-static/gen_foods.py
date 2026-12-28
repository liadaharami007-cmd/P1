# Builds the built-in food table from USDA FoodData Central (SR Legacy / Foundation). Each row keeps its fdcId.
import json, time, urllib.parse, urllib.request, sys
# (he names, state or None, query, must-include words, must-exclude words)
SPEC = [
 (['אורז בסמטי','בסמטי','אורז לבן','אורז'],'cooked','rice white long-grain regular cooked',['white','long-grain','cooked'],['parboiled','instant','glutinous']),
 (['אורז בסמטי','בסמטי','אורז לבן','אורז'],'raw','rice white long-grain regular raw',['white','long-grain','raw'],['parboiled','instant']),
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
 (['שיבולת שועל','קוואקר'],'raw','cereals oats regular and quick not fortified dry',['oats','regular and quick','dry'],['instant']),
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
 (['חלב'],None,'milk whole 3.25% milkfat with added vitamin d',['milk','3.25%'],['dry','canned']),
 (['גבינה צהובה'],None,'cheese gouda',['gouda'],[]),
 (['מוצרלה'],None,'cheese mozzarella whole milk',['mozzarella','whole milk'],['low']),
 (['גבינה בולגרית','פטה'],None,'cheese feta',['feta'],[]),
 (['פרמזן'],None,'cheese parmesan hard',['parmesan','hard'],[]),
 (['גבינה לבנה','גבינת שמנת'],None,'cheese cream',['cream'],['low','fat free']),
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
]
def search(q):
    url='https://api.nal.usda.gov/fdc/v1/foods/search?'+urllib.parse.urlencode({'query':q,'pageSize':25,'dataType':'SR Legacy,Foundation'})
    for i in range(4):
        try:
            with urllib.request.urlopen(url,timeout=30) as r: return json.load(r)['foods']
        except Exception as e: time.sleep(2+i*3); err=e
    raise err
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
    time.sleep(0.3)
json.dump(out,open(sys.argv[1],'w'),ensure_ascii=False,indent=0)
print('rows',len(out),'miss',len(bad))
