// A shift is private to its owner. Menu names and amounts are snapped at the
// time of sale. Corrections void an entry and never rewrite the original sale.
const maximum = 9_999_999_999;
const money = (n,min=0) => Number.isSafeInteger(n)&&n>=min&&n<=maximum;
const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const methods = ['cash','card','transfer'];
const categories = ['supplies','transport','rent','utilities','labor','other'];
const validId = x => typeof x==='string' && idPattern.test(x);
const stable = x => Array.isArray(x)?x.map(stable):
  x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;

function totals(entries){
  const byMethod=Object.fromEntries(methods.map(key=>[key,{sales:0,expenses:0}]));
  let sales=0,expenses=0,saleCount=0,expenseCount=0;
  for(const group of entries){
    const row=byMethod[group.method];
    row.sales+=Number(group.sales);row.expenses+=Number(group.expenses);
    sales+=Number(group.sales);expenses+=Number(group.expenses);
    saleCount+=Number(group.sale_count);expenseCount+=Number(group.expense_count);
  }
  return {sales,expenses,saleCount,expenseCount,byMethod};
}
function summary(row,groups){
  const numbers=totals(groups),cash=numbers.byMethod.cash;
  const opening=Number(row.opening),counted=row.counted==null?null:Number(row.counted);
  const expected=opening+cash.sales-cash.expenses;
  return {id:row.id,openedAt:row.opened_at,closedAt:row.closed_at,opening,counted,
    ...numbers,expected,difference:counted==null?null:counted-expected};
}
function record(e){
  return {id:e.id,createdAt:e.created_at,kind:e.kind,method:e.method,amount:Number(e.amount),
    category:e.category,lines:e.lines,voidedAt:e.voided_at};
}
export function createLedger({check,digest}){
  async function stats(tx,uid,ids){
    if(!ids.length)return [];
    return tx`select shift_id,method,
      sum(amount) filter(where kind='sale') as sales,
      sum(amount) filter(where kind='expense') as expenses,
      count(*) filter(where kind='sale') as sale_count,
      count(*) filter(where kind='expense') as expense_count
      from hola.desk_entries where user_id=${uid} and shift_id=any(${ids}::uuid[]) and voided_at is null
      group by shift_id,method`;
  }
  async function today(tx,uid){
    const [day]=await tx`select to_char(now() at time zone 'America/Cancun','YYYY-MM-DD') as date`;
    const rows=await tx`select method,
      sum(amount) filter(where kind='sale') as sales,
      sum(amount) filter(where kind='expense') as expenses,
      count(*) filter(where kind='sale') as sale_count,
      count(*) filter(where kind='expense') as expense_count
      from hola.desk_entries where user_id=${uid} and voided_at is null
        and created_at>=(${day.date}::date::timestamp at time zone 'America/Cancun')
        and created_at<((${day.date}::date+1)::timestamp at time zone 'America/Cancun')
      group by method`;
    return {day:day.date,...totals(rows)};
  }
  // Use the time of each non-voided entry, even for a shift spanning midnight.
  // The database supplies the calendar so travel and device time cannot change it.
  async function week(tx,uid){
    const calendar=await tx`select to_char((now() at time zone 'America/Cancun')::date-n,'YYYY-MM-DD') as day
      from generate_series(6,0,-1) n order by n desc`;
    const from=calendar[0].day,through=calendar[6].day;
    const window=tx`user_id=${uid} and voided_at is null
      and created_at>=(${from}::date::timestamp at time zone 'America/Cancun')
      and created_at<((${through}::date+1)::timestamp at time zone 'America/Cancun')`;
    const rows=await tx`select to_char(created_at at time zone 'America/Cancun','YYYY-MM-DD') as day,method,
      sum(amount) filter(where kind='sale') as sales,
      sum(amount) filter(where kind='expense') as expenses,
      count(*) filter(where kind='sale') as sale_count,
      count(*) filter(where kind='expense') as expense_count
      from hola.desk_entries where ${window} group by 1,method`;
    const days=calendar.map(({day})=>{
      const {sales,expenses,saleCount,expenseCount}=totals(rows.filter(row=>row.day===day));
      return {day,sales,expenses,saleCount,expenseCount};
    });
    // Use the original quantities and prices. Show the latest sold name for a
    // renamed item, and keep different item IDs with matching names distinct.
    const leaders=await tx`select line->>'item' as item,
      (array_agg(line->>'name' order by created_at desc,id desc))[1] as name,
      sum((line->>'quantity')::bigint) as quantity,
      sum((line->>'quantity')::bigint*(line->>'price')::bigint) as sales
      from hola.desk_entries cross join lateral jsonb_array_elements(lines) as line
      where ${window} and kind='sale' group by 1
      order by quantity desc, sales desc, item limit 5`;
    const items=leaders.map(({item,name,quantity,sales})=>({item,name,quantity:Number(quantity),sales:Number(sales)}));
    return {week:{from,through,...totals(rows),days,items}};
  }
  async function details(tx,uid,row,groups){
    const records=await tx`select * from hola.desk_entries
      where user_id=${uid} and shift_id=${row.id} order by created_at desc,id desc`;
    return {...summary(row,groups),version:row.version,entries:records.map(record)};
  }
  async function read(tx,uid,selected){
    check(selected==null||validId(selected));
    const active=await tx`select * from hola.desk_shifts where user_id=${uid} and closed_at is null`;
    const recent=await tx`select * from hola.desk_shifts where user_id=${uid} and closed_at is not null
      order by opened_at desc,id desc limit 30`;
    const picked=selected?await tx`select * from hola.desk_shifts
      where user_id=${uid} and id=${selected} and closed_at is not null`:[];
    check(!selected||picked.length,409,'changed');
    const values=await stats(tx,uid,[...active,...recent,...picked].map(r=>r.id));
    const groups=row=>values.filter(v=>v.shift_id===row.id);
    return {book:{
      active:active.length?await details(tx,uid,active[0],groups(active[0])):null,
      recent:recent.map(r=>summary(r,groups(r))),
      detail:picked.length?await details(tx,uid,picked[0],groups(picked[0])):null,
      today:await today(tx,uid)
    }};
  }
  async function archive(tx,uid,cursor){
    // One shift per page keeps downloads within the response budget even on
    // very busy days. The opaque cursor can only address this owner's shifts.
    check(cursor==null||validId(cursor));
    const rows=await tx`select * from hola.desk_shifts where user_id=${uid}
      ${cursor?tx`and (opened_at,id)<(select opened_at,id from hola.desk_shifts where id=${cursor} and user_id=${uid})`:tx``}
      order by opened_at desc,id desc limit 2`;
    if(!rows.length)return {shifts:[],cursor:null};
    const [first]=rows;
    return {shifts:[await details(tx,uid,first,await stats(tx,uid,[first.id]))],cursor:rows.length>1?first.id:null};
  }
  async function entry(tx,user,b,shift){
    const uid=user.user_id;
    check(methods.includes(b.method));
    let amount=0,category=null;
    const lines=[];
    if(b.op==='expense'){
      check(categories.includes(b.category)&&money(b.amount,1));
      category=b.category;amount=b.amount;
    }else{
      check(Array.isArray(b.lines)&&b.lines.length>=1&&b.lines.length<=60);
      const [menu]=await tx`select e.profile from hola.effective_profiles e join hola.owners o on o.id=e.id
        join hola.cards c on c.id=e.id where o.user_id=${uid} and c.practice=${user.practice}`;
      check(menu,403,'unassigned');
      const chosen=new Set();
      for(const l of b.lines){
        check(typeof l?.item==='string'&&!chosen.has(l.item)&&Number.isInteger(l.quantity)&&l.quantity>=1&&l.quantity<=99);
        chosen.add(l.item);
        const item=menu.profile.items.find(i=>i.id===l.item);
        check(item&&item.price*100===l.price,409,'changed');
        lines.push({item:item.id,name:item.name.es,quantity:l.quantity,price:item.price*100});
        amount+=item.price*100*l.quantity;
      }
      check(money(amount,1));
    }
    // Leave room in a response for both the active and one past shift.
    const [size]=await tx`select coalesce(sum(360+octet_length(lines::text)),0) as bytes
      from hola.desk_entries where shift_id=${shift.id} and user_id=${uid}`;
    check(Number(size.bytes)+new TextEncoder().encode(JSON.stringify(lines)).length<=1_350_000,400,'close_shift');
    await tx`insert into hola.desk_entries(user_id,shift_id,kind,amount,method,category,lines)
      values(${uid},${shift.id},${b.op},${amount},${b.method},${category},${tx.json(lines)})`;
  }
  return async (tx,user,b)=>{
    check(user.kind==='owner',403,'forbidden');
    const uid=user.user_id;
    if(b.op==='read')return read(tx,uid,b.id);
    if(b.op==='week')return week(tx,uid);
    if(b.op==='export')return archive(tx,uid,b.cursor);
    check(['open','sale','expense','void','close'].includes(b.op)&&validId(b.requestId));
    const hash=await digest(JSON.stringify(stable(b)));
    const [seen]=await tx`select digest from hola.desk_commands where user_id=${uid} and request_id=${b.requestId}`;
    if(seen){
      check(seen.digest===hash,409,'changed');
      return read(tx,uid);
    }
    // The desk account row is locked across this transaction, including replay
    // detection, version comparison, insertion and return of updated totals.
    const [active]=await tx`select * from hola.desk_shifts
      where user_id=${uid} and closed_at is null for update`;
    if(b.op==='open'){
      check(!active,409,'changed');check(money(b.opening));
      await tx`insert into hola.desk_shifts(user_id,opening) values(${uid},${b.opening})`;
    }else{
      check(active&&active.version===b.version,409,'changed');
      if(b.op==='close'){
        check(b.counted==null||money(b.counted));
        await tx`update hola.desk_shifts set closed_at=clock_timestamp(), counted=${b.counted??null}
          where id=${active.id} and user_id=${uid}`;
      }else if(b.op==='void'){
        check(validId(b.entry));
        const corrected=await tx`update hola.desk_entries set voided_at=clock_timestamp() where user_id=${uid}
          and id=${b.entry} and shift_id=${active.id} and voided_at is null returning id`;
        check(corrected.length,409,'changed');
      }else await entry(tx,user,b,active);
      await tx`update hola.desk_shifts set version=gen_random_uuid() where id=${active.id} and user_id=${uid}`;
    }
    await tx`insert into hola.desk_commands(user_id,request_id,digest) values(${uid},${b.requestId},${hash})`;
    return read(tx,uid);
  };
}
