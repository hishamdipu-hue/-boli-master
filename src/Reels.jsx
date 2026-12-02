import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import './social-preview-layouts.css';
import { Play, Search, Plus, X, Heart, MessageCircle, Share2, Trash2, UserRound, Send, RefreshCw, Video } from 'lucide-react';

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const ALLOWED_VIDEO_TYPES = ['video/mp4','video/webm','video/quicktime','video/x-m4v'];

export default function Reels({ userId, userName, creatorRankings = [], followedCreatorIds = [], creatorLoading = false, onToggleCreatorFollow = () => {}, parentBusy = false }) {
  const [reels,setReels]=useState([]);
  const [profiles,setProfiles]=useState({});
  const [bolis,setBolis]=useState({});
  const [myBolis,setMyBolis]=useState([]);
  const [comments,setComments]=useState({});
  const [openComments,setOpenComments]=useState({});
  const [drafts,setDrafts]=useState({});
  const [search,setSearch]=useState('');
  const [feedSort,setFeedSort]=useState('latest');
  const [creatorFilter,setCreatorFilter]=useState(null);
  const [showCreate,setShowCreate]=useState(false);
  const [caption,setCaption]=useState('');
  const [videoFile,setVideoFile]=useState(null);
  const [preview,setPreview]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [activeCreator,setActiveCreator]=useState(null);

  const load = useCallback(async()=>{
    if(!userId)return;
    setLoading(true);setError('');
    try{
      const {data:rows,error:reelError}=await supabase.from('boli_reels').select('id,created_by,caption,media_path,duration_seconds,created_at').order('created_at',{ascending:false}).limit(1000);
      if(reelError)throw reelError;
      const list=rows||[];
      const ids=[...new Set(list.map(r=>r.created_by))];
      let profileRows=[];
      if(ids.length){
        const {data,error:profileError}=await supabase.from('boli_profiles').select('user_id,vessel_name,avatar_path').in('user_id',ids);
        if(profileError)throw profileError;
        profileRows=profileRows.concat(profileError?[]:(data||[]));
      }
      const profileMap={};
      profileRows.forEach(p=>{profileMap[p.user_id]={name:p.vessel_name||'BOLI member',avatar:p.avatar_path?supabase.storage.from('boli-avatars').getPublicUrl(p.avatar_path).data.publicUrl:null};});
      const hydrated=await Promise.all(list.map(async reel=>{
        const {data,error:urlError}=await supabase.storage.from('boli-reels').createSignedUrl(reel.media_path,3600);
        if(urlError)console.warn('Could not sign BOLI reel media:',urlError.message);
        return {...reel,media_url:data?.signedUrl||null};
      }));
      setProfiles(profileMap);setReels(hydrated);
      const reelIds=list.map(r=>r.id);
      if(reelIds.length){
        const [likeResult,commentResult]=await Promise.all([
          supabase.from('boli_reel_bolis').select('reel_id,user_id'),
          supabase.from('boli_reel_comments').select('id,reel_id,author_id,body,created_at').in('reel_id',reelIds).order('created_at',{ascending:true}).limit(500)
        ]);
        if(likeResult.error)throw likeResult.error;if(commentResult.error)throw commentResult.error;
        const counts={};(likeResult.data||[]).forEach(x=>counts[x.reel_id]=(counts[x.reel_id]||0)+1);
        setBolis(counts);setMyBolis((likeResult.data||[]).filter(x=>x.user_id===userId).map(x=>x.reel_id));
        const commentRows=commentResult.data||[];
        const commentAuthors=[...new Set(commentRows.map(x=>x.author_id).filter(id=>!profileMap[id]))];
        if(commentAuthors.length){
          const {data:extra}=await supabase.from('boli_profiles').select('user_id,vessel_name,avatar_path').in('user_id',commentAuthors);
          (extra||[]).forEach(p=>{profileMap[p.user_id]={name:p.vessel_name||'BOLI member',avatar:p.avatar_path?supabase.storage.from('boli-avatars').getPublicUrl(p.avatar_path).data.publicUrl:null};});
          setProfiles({...profileMap});
        }
        const grouped={};commentRows.forEach(c=>(grouped[c.reel_id]||(grouped[c.reel_id]=[])).push({...c,author_name:profileMap[c.author_id]?.name||'BOLI member'}));
        setComments(grouped);
      }else{setBolis({});setMyBolis([]);setComments({});}
    }catch(e){setError(e.message||'Could not load BOLI Reels.');}
    finally{setLoading(false);}
  },[userId]);

  useEffect(()=>{load();},[load]);
  useEffect(()=>{if(!preview)return;return()=>URL.revokeObjectURL(preview)},[preview]);
  useEffect(()=>{const target=new URLSearchParams(window.location.search).get('reel');if(target&&reels.some(r=>r.id===target)){setCreatorFilter(null);document.getElementById('reel-'+target)?.scrollIntoView({behavior:'smooth',block:'center'});}},[reels]);

  const visibleReels=useMemo(()=>{
    let result=reels;
    if(creatorFilter)result=result.filter(r=>r.created_by===creatorFilter);
    const term=search.trim().toLowerCase();
    if(term)result=result.filter(r=>(r.caption||'').toLowerCase().includes(term)||(profiles[r.created_by]?.name||'').toLowerCase().includes(term));
    result=[...result].sort((a,b)=>feedSort==='popular'?((bolis[b.id]||0)-(bolis[a.id]||0)||new Date(b.created_at)-new Date(a.created_at)):new Date(b.created_at)-new Date(a.created_at));
    return result;
  },[reels,creatorFilter,search,profiles,feedSort,bolis]);

  useEffect(()=>{
    const videos=[...document.querySelectorAll('.reel-video')];
    if(!('IntersectionObserver' in window))return;
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      const video=entry.target;
      if(entry.isIntersecting&&entry.intersectionRatio>=0.6){video.play().catch(()=>{});}
      else video.pause();
    }),{threshold:[0,0.6,1]});
    videos.forEach(video=>observer.observe(video));
    return()=>observer.disconnect();
  },[reels,visibleReels]);

  async function publish(e){
    e.preventDefault();
    if(!videoFile||!caption.trim())return;
    if(!ALLOWED_VIDEO_TYPES.includes(videoFile.type)){setError('Choose an MP4, WebM or MOV video.');return;}
    if(videoFile.size>MAX_VIDEO_BYTES){setError('Your video must be 100 MB or smaller.');return;}
    setBusy(true);setError('');setNotice('');
    const path=userId+'/'+crypto.randomUUID()+'-'+videoFile.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    try{
      const {error:uploadError}=await supabase.storage.from('boli-reels').upload(path,videoFile,{contentType:videoFile.type,upsert:false});
      if(uploadError)throw uploadError;
      const {error:insertError}=await supabase.from('boli_reels').insert({created_by:userId,caption:caption.trim(),media_path:path});
      if(insertError){await supabase.storage.from('boli-reels').remove([path]);throw insertError;}
      setCaption('');setVideoFile(null);setPreview('');setShowCreate(false);setNotice('Your Reel is now in BOLI.');await load();
    }catch(e){setError(e.message||'Could not publish your Reel.');}
    finally{setBusy(false);}
  }

  async function toggleBoli(reel){
    const active=myBolis.includes(reel.id);setBusy(true);setError('');
    try{
      if(active){
        const {error}=await supabase.from('boli_reel_bolis').delete().eq('reel_id',reel.id).eq('user_id',userId);
        if(error)throw error;
        setMyBolis(v=>v.filter(id=>id!==reel.id));setBolis(v=>({...v,[reel.id]:Math.max(0,(v[reel.id]||0)-1)}));
      }else{
        const {error}=await supabase.from('boli_reel_bolis').insert({reel_id:reel.id,user_id:userId});
        if(error)throw error;
        setMyBolis(v=>[...v,reel.id]);setBolis(v=>({...v,[reel.id]:(v[reel.id]||0)+1}));
      }
    }catch(e){setError(e.message||'Could not update Boli.');}
    finally{setBusy(false);}
  }

  async function postComment(e,reelId){
    e.preventDefault();const body=(drafts[reelId]||'').trim();if(!body)return;
    setBusy(true);setError('');
    try{
      const {data,error}=await supabase.from('boli_reel_comments').insert({reel_id:reelId,author_id:userId,body}).select('id,reel_id,author_id,body,created_at').single();
      if(error)throw error;
      setComments(v=>({...v,[reelId]:[...(v[reelId]||[]),{...data,author_name:userName||'You'}]}));
      setDrafts(v=>({...v,[reelId]:''}));
    }catch(e){setError(e.message||'Could not post your comment.');}
    finally{setBusy(false);}
  }

  async function share(reel){
    const url=new URL('/',window.location.origin);url.searchParams.set('reel',reel.id);
    const shareData={title:'BOLI Reel',text:reel.caption.slice(0,180),url:url.toString()};
    try{
      if(navigator.share){await navigator.share(shareData);return;}
      await navigator.clipboard.writeText(url.toString());setNotice('Reel link copied. Share it with your community.');
    }catch(e){if(e?.name!=='AbortError'){try{window.prompt('Copy this BOLI Reel link:',url.toString());}catch{setError('Could not open sharing options.');}}}
  }

  async function remove(reel){
    if(!window.confirm('Delete this Reel permanently?'))return;
    setBusy(true);setError('');
    try{
      const {error}=await supabase.from('boli_reels').delete().eq('id',reel.id).eq('created_by',userId);
      if(error)throw error;
      await supabase.storage.from('boli-reels').remove([reel.media_path]);
      setReels(v=>v.filter(x=>x.id!==reel.id));setNotice('Your Reel was deleted.');
    }catch(e){setError(e.message||'Could not delete this Reel.');}
    finally{setBusy(false);}
  }

  const creatorReels=activeCreator?reels.filter(r=>r.created_by===activeCreator):[];
  const creatorBoliRanks=Object.entries(reels.reduce((acc,reel)=>{acc[reel.created_by]=(acc[reel.created_by]||0)+(bolis[reel.id]||0);return acc;},{})).sort((a,b)=>b[1]-a[1]);
  const creatorHighlights=Object.entries(reels.reduce((acc,reel)=>{const id=reel.created_by;acc[id]=(acc[id]||0)+1;return acc;},{})).sort((a,b)=>b[1]-a[1]).slice(0,12);
  return <section className="content-view reels-view">
    <div className="reels-heading"><div><span className="eyebrow">BOLI · VIDEO STORIES</span><h1>Reels</h1><p className="muted">Short videos from the people and islands of our community.</p></div><button type="button" className="primary-button reels-create-button" onClick={()=>setShowCreate(v=>!v)}><Plus size={17}/> Create Reel</button></div>
    <section className="reels-creator-directory" aria-labelledby="reels-creator-directory-title">
      <div className="reels-creators-heading"><strong id="reels-creator-directory-title">Discover creators</strong><span>Follow members and explore community rankings</span></div>
      {creatorLoading?<div className="phase-two-loading"><RefreshCw size={15}/> Loading creators…</div>:creatorRankings.length===0?<p className="muted">Approved creators will appear here as verified earnings are recorded.</p>:<div className="reels-creator-directory-list">{creatorRankings.map((creator,index)=><article className="reels-creator-directory-row" key={creator.creator_id}>
        <strong className="reel-rank-number">#{index+1}</strong>
        <button type="button" className="reels-creator-mini" aria-label={`Open ${creator.vessel_name||'creator'} profile`} onClick={()=>{setCreatorFilter(creator.creator_id);setActiveCreator(creator.creator_id)}}>{creator.avatar_path?<img src={supabase.storage.from('boli-avatars').getPublicUrl(creator.avatar_path).data.publicUrl} alt=""/>:(creator.vessel_name||'B').slice(0,1).toUpperCase()}</button>
        <div className="reels-creator-directory-info"><strong>{creator.vessel_name||'BOLI creator'}</strong><small>{Number(creator.follower_count||0).toLocaleString()} followers · {Number(creator.verified_boli_earned||0).toLocaleString()} BOLI earned</small></div>
        {creator.creator_id!==userId&&<button type="button" className="text-button" disabled={parentBusy} onClick={()=>onToggleCreatorFollow(creator.creator_id)}>{followedCreatorIds.includes(creator.creator_id)?'Following':'Follow'}</button>}
      </article>)}</div>}
    </section>
    <div className="reels-tools"><label className="reels-search"><Search size={17}/><input value={search} onChange={e=>{setSearch(e.target.value);setCreatorFilter(null)}} placeholder="Discover videos or creators"/></label>{creatorFilter&&<button className="reels-filter-clear" onClick={()=>setCreatorFilter(null)}>Clear creator filter <X size={14}/></button>}</div>
    <div className="reels-discovery-tabs"><button type="button" className={feedSort==='latest'?'active':''} onClick={()=>setFeedSort('latest')}>Latest</button><button type="button" className={feedSort==='popular'?'active':''} onClick={()=>setFeedSort('popular')}>Most Boli</button><span>{visibleReels.length} videos</span></div>
    {creatorBoliRanks.length>0&&<div className="reel-boli-leaderboard"><div className="reels-creators-heading"><strong>Reel Boli leaderboard</strong><span>Ranked by Boli received</span></div><ol>{creatorBoliRanks.map(([id,total],index)=><li key={id}><span className="reel-rank-number">{index+1}</span><span className="reel-rank-avatar">{profiles[id]?.avatar?<img src={profiles[id].avatar} alt=""/>:(profiles[id]?.name||'B').slice(0,1).toUpperCase()}</span><strong>{profiles[id]?.name||'BOLI member'}</strong><b>{total} Boli</b></li>)}</ol></div>}
    {creatorHighlights.length>0&&<div className="reels-creators"><div className="reels-creators-heading"><strong>Creators in BOLI</strong><span>Discover their videos</span></div><div className="reels-creators-strip">{creatorHighlights.map(([id,count])=><button type="button" className={creatorFilter===id?'active':''} key={id} onClick={()=>{setCreatorFilter(id);setActiveCreator(id)}}><span className="reels-creator-mini">{profiles[id]?.avatar?<img src={profiles[id].avatar} alt=""/>:(profiles[id]?.name||'B').slice(0,1).toUpperCase()}</span><b>{profiles[id]?.name||'BOLI member'}</b><small>{count} {count===1?'Reel':'Reels'}</small></button>)}</div></div>}
    {error&&<div className="phase-two-alert error">{error}<button onClick={()=>setError('')}>×</button></div>}{notice&&<div className="phase-two-alert success">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
    {showCreate&&<form className="reels-create-panel" onSubmit={publish}><div className="reels-create-top"><strong>Publish a Reel</strong><button type="button" className="phase-two-icon-button" onClick={()=>setShowCreate(false)}><X size={17}/></button></div><label>Video caption<textarea rows="3" maxLength="2200" value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Tell the BOLI community about this moment…" required/></label><label className="phase-two-file-label"><Video size={17}/>{videoFile?videoFile.name:'Choose a video'}<input type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v" onChange={e=>{const f=e.target.files?.[0]||null;setVideoFile(f);setPreview(f?URL.createObjectURL(f):'')}}/></label>{preview&&<video className="reels-upload-preview" src={preview} controls playsInline/>}<small className="muted">MP4, WebM or MOV · Maximum 100 MB. Your video is visible to signed-in BOLI members.</small><button className="primary-button" type="submit" disabled={busy||!videoFile||!caption.trim()}>{busy?'Publishing…':'Publish Reel'}</button></form>}
    {activeCreator&&<div className="reels-creator-panel"><button className="phase-two-icon-button" onClick={()=>{setActiveCreator(null);setCreatorFilter(null)}}><X size={16}/></button><div className="reels-creator-avatar">{profiles[activeCreator]?.avatar?<img src={profiles[activeCreator].avatar} alt=""/>:<UserRound size={24}/>}</div><strong>{profiles[activeCreator]?.name||'BOLI member'}</strong><span>{creatorReels.length} Reels published · Showing creator videos</span></div>}
    {loading&&<div className="phase-two-loading"><RefreshCw size={15}/> Loading Reels…</div>}
    <div className="reels-feed">{visibleReels.map(reel=><article className="reel-card" id={'reel-'+reel.id} key={reel.id}>
      <div className="reel-author-row"><button type="button" className="reel-author-button" onClick={()=>{setActiveCreator(reel.created_by);setCreatorFilter(reel.created_by)}}><span className="reel-avatar">{profiles[reel.created_by]?.avatar?<img src={profiles[reel.created_by].avatar} alt=""/>:(profiles[reel.created_by]?.name||'B').slice(0,1).toUpperCase()}</span><span><strong>{profiles[reel.created_by]?.name||'BOLI member'}</strong><small>{new Date(reel.created_at).toLocaleDateString()}</small></span></button>{reel.created_by===userId&&<button type="button" className="reel-delete" title="Delete your Reel" onClick={()=>remove(reel)} disabled={busy}><Trash2 size={16}/></button>}</div>
      {reel.media_url?<video className="reel-video" src={reel.media_url} controls playsInline muted loop preload="metadata"/>:<div className="reel-video-missing"><Video size={30}/><span>Video is unavailable. Refresh to try again.</span></div>}
      <p className="reel-caption">{reel.caption}</p>
      <div className="reel-actions"><button type="button" className={myBolis.includes(reel.id)?'active':''} onClick={()=>toggleBoli(reel)} disabled={busy}><Heart size={17}/><span>Boli</span><b>{bolis[reel.id]||0}</b></button><button type="button" onClick={()=>setOpenComments(v=>({...v,[reel.id]:!v[reel.id]}))}><MessageCircle size={17}/><span>Comment</span><b>{(comments[reel.id]||[]).length}</b></button><button type="button" onClick={()=>share(reel)}><Share2 size={17}/><span>Share</span></button></div>
      {openComments[reel.id]&&<div className="reel-comments">{(comments[reel.id]||[]).map(c=><div className="reel-comment" key={c.id}><strong>{c.author_name||'BOLI member'}</strong><span>{c.body}</span></div>)}{!(comments[reel.id]||[]).length&&<small className="muted">Be the first to comment.</small>}<form onSubmit={e=>postComment(e,reel.id)}><input maxLength="1500" value={drafts[reel.id]||''} onChange={e=>setDrafts(v=>({...v,[reel.id]:e.target.value}))} placeholder="Write a comment…" required/><button type="submit" disabled={busy||!(drafts[reel.id]||'').trim()}><Send size={16}/></button></form></div>}
    </article>)}</div>
    {!loading&&!visibleReels.length&&<div className="reels-empty"><Play size={30}/><h3>{search||creatorFilter?'No matching Reels':'The BOLI Reel feed is ready'}</h3><p>{search||creatorFilter?'Try another search or clear the creator filter.':'Share the first short video and bring a moment from your island to the BOLI community.'}</p><button type="button" className="primary-button" onClick={()=>setShowCreate(true)}>Create the first Reel</button></div>}
  </section>;
}
