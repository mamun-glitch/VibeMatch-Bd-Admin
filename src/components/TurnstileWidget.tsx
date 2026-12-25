import {useEffect,useRef} from 'react';

declare global {
  interface Window {
    turnstile?:{
      render:(container:HTMLElement,options:{sitekey:string;callback:(token:string)=>void;'error-callback'?:()=>void})=>string;
      reset:(widgetId:string)=>void;
    };
  }
}

export function TurnstileWidget({siteKey,onToken,onError}:{siteKey:string;onToken:(token:string)=>void;onError:(message:string)=>void}){
  const container=useRef<HTMLDivElement|null>(null);
  const widget=useRef<string|null>(null);
  useEffect(()=>{
    let cancelled=false;
    const render=()=>{
      if(cancelled||!container.current||!window.turnstile)return;
      widget.current=window.turnstile.render(container.current,{
        sitekey:siteKey,
        callback:onToken,
        'error-callback':()=>onError('Human verification failed. Please try again.'),
      });
    };
    const existing=document.querySelector<HTMLScriptElement>('script[data-vibematch-turnstile]');
    if(window.turnstile)render();
    else if(existing){
      existing.addEventListener('load',render,{once:true});
    }else{
      const script=document.createElement('script');
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js';
      script.async=true;script.defer=true;script.dataset.vibematchTurnstile='true';
      script.addEventListener('load',render,{once:true});
      script.addEventListener('error',()=>onError('Human verification is unavailable. Please retry.'),{once:true});
      document.head.appendChild(script);
    }
    return()=>{cancelled=true;if(widget.current&&window.turnstile)window.turnstile.reset(widget.current);};
  },[siteKey,onToken,onError]);
  return <div ref={container} className="min-h-20"/>;
}
