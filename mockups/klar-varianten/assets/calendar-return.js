const KEY='family-dashboard:calendar-return:v1';
const files=['index.html',''];
export function calendarReturn(){
  try{
    const state=JSON.parse(sessionStorage.getItem(KEY)),url=new URL(state.href,location.href),directory=new URL('./',location.href);
    if(url.origin===directory.origin && url.pathname.slice(0,url.pathname.lastIndexOf('/')+1)===directory.pathname && files.includes(url.pathname.split('/').at(-1)))return state;
  }catch{}
  return {href:'./',scroll:null};
}
export function rememberCalendar(scroll){
  const file=location.pathname.split('/').at(-1);
  try{sessionStorage.setItem(KEY,JSON.stringify({href:'./'+file+location.search+location.hash,scroll}));}catch{}
}
