const prefix = '/local/familie/api/';
const mobilePrefix = prefix + 'mobile/';
const context = Object.freeze({mobile:true});

// Dispatch only the routes used by the iPhone app, after the usual access check.
// The scope is set here, never from a client header or a device type claim.
export function createMobileApi({organizer,settings,shopping}) {
  const routes = new Map([
    ['GET settings',settings],
    ['GET organizer',organizer],['POST organizer',organizer],
    ['POST organizer/settings/unlock',organizer],['POST organizer/settings/lock',organizer],['POST organizer/settings/touch',organizer],
    ['GET ha-shopping',shopping],['POST ha-shopping/change',shopping],
    ['GET ha-shopping/config',shopping],['POST ha-shopping/config',shopping]
  ]);
  return async (req,res,url) => {
    if (!url.pathname.startsWith(mobilePrefix)) return false;
    const route = url.pathname.slice(mobilePrefix.length);
    const handler = routes.get(`${req.method} ${route}`);
    if (handler) {
      const target = new URL(url);
      target.pathname = prefix + route;
      if (await handler(req,res,target,context)) return true;
    }
    req.resume();res.writeHead(404,{'Cache-Control':'no-store'});res.end();
    return true;
  };
}
