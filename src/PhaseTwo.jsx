import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import './social-preview-layouts.css';
import { shareBoliContent } from './shareContent';
import { UsersRound, Plus, Camera, Send, Clock3, X, Search, Image as ImageIcon, RefreshCw, Heart, MessageCircle, Share2 } from 'lucide-react';

export default function PhaseTwo({ userId, userName }) {
  const [view,setView]=useState('groups');
  const [groupSearch,setGroupSearch]=useState('');
  const [groups,setGroups]=useState([]);
  const [members,setMembers]=useState([]);
  const [posts,setPosts]=useState([]);
  const [stories,setStories]=useState([]);
  const [profiles,setProfiles]=useState({});
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showCreate,setShowCreate]=useState(false);
  const [groupName,setGroupName]=useState('');
  const [groupAtoll,setGroupAtoll]=useState('');
  const [groupIsland,setGroupIsland]=useState('');
  const [groupDescription,setGroupDescription]=useState('');
  const [activeGroup,setActiveGroup]=useState(null);
  const [feedGroupId,setFeedGroupId]=useState('');
  const [postDraft,setPostDraft]=useState('');
  const [postFile,setPostFile]=useState(null);
  const [postPreview,setPostPreview]=useState('');
  const [postReactions,setPostReactions]=useState({});
  const [myPostReactions,setMyPostReactions]=useState([]);
  const [postComments,setPostComments]=useState({});
  const [commentDrafts,setCommentDrafts]=useState({});
  const [openPostComments,setOpenPostComments]=useState({});
  const [postShareCounts,setPostShareCounts]=useState({});
  const postFileRef=useRef(null);
  const [storyDraft,setStoryDraft]=useState('');
  const [storyFile,setStoryFile]=useState(null);
  const [storyPreview,setStoryPreview]=useState('');
  const [openedStory,setOpenedStory]=useState(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true); setError('');
    try {
      const now = new Date().toISOString();
      const [g,m,s] = await Promise.all([
        supabase.from('boli_groups').select('id,name,description,atoll,island,created_by,created_at').order('created_at',{ascending:false}),
        supabase.from('boli_group_members').select('group_id,user_id,role,joined_at'),
        supabase.from('boli_stories').select('id,user_id,body,media_path,media_type,expires_at,created_at').gt('expires_at',now).order('created_at',{ascending:false}).limit(80)
      ]);
      if(g.error) throw g.error; if(m.error) throw m.error; if(s.error) throw s.error;
      const groupRows=g.data||[], memberRows=m.data||[], storyRows=s.data||[];
      setGroups(groupRows); setMembers(memberRows);
      const myGroups=memberRows.filter(x=>x.user_id===userId).map(x=>x.group_id);
      const {data:p,error:pe}=myGroups.length
        ? await supabase.from('boli_group_posts').select('id,group_id,author_id,body,media_path,media_type,created_at').in('group_id',myGroups).order('created_at',{ascending:false}).limit(100)
        : {data:[],error:null};
      if(pe) throw pe;
      const hydratedPosts=await Promise.all((p||[]).map(async post=>{if(!post.media_path)return {...post,media_url:null};const {data}=await supabase.storage.from('boli-community').createSignedUrl(post.media_path,3600);return {...post,media_url:data?.signedUrl||null}}));
      setPosts(hydratedPosts);
      const postIds=(p||[]).map(x=>x.id);
      // Keep comment grouping in the load() scope so profile hydration can use it.
      const groupedComments={};
      if(postIds.length){
        const [reactionResult,commentResult,shareResult]=await Promise.all([
          supabase.from('boli_group_post_reactions').select('post_id,user_id').in('post_id',postIds),
          supabase.from('boli_group_post_comments').select('id,post_id,author_id,body,created_at').in('post_id',postIds).order('created_at',{ascending:true}),
          supabase.from('boli_group_post_shares').select('post_id').in('post_id',postIds)
        ]);
        if(reactionResult.error)throw reactionResult.error;if(commentResult.error)throw commentResult.error;if(shareResult.error)throw shareResult.error;
        const reactionCounts={};(reactionResult.data||[]).forEach(x=>reactionCounts[x.post_id]=(reactionCounts[x.post_id]||0)+1);
        setPostReactions(reactionCounts);setMyPostReactions((reactionResult.data||[]).filter(x=>x.user_id===userId).map(x=>x.post_id));
        (commentResult.data||[]).forEach(x=>(groupedComments[x.post_id]||(groupedComments[x.post_id]=[])).push(x));
        const shareCounts={};(shareResult.data||[]).forEach(x=>shareCounts[x.post_id]=(shareCounts[x.post_id]||0)+1);setPostShareCounts(shareCounts);
      }else{setPostReactions({});setMyPostReactions([]);setPostComments({});setPostShareCounts({});}
      const profileIds=[...new Set([...storyRows.map(x=>x.user_id),...(p||[]).map(x=>x.author_id),...((postIds.length?Object.values((await supabase.from('boli_group_post_comments').select('author_id').in('post_id',postIds)).data||[]):[]).map(x=>x.author_id))])];
      let profileRows=[];
      if(profileIds.length){
        const {data,error:profileError}=await supabase.from('boli_profiles').select('user_id,vessel_name,avatar_path').in('user_id',profileIds);
        if(profileError) throw profileError;
        profileRows=data||[];
      }
      const profileMap={};
      profileRows.forEach(x=>{profileMap[x.user_id]={name:x.vessel_name||'BOLI member',avatar:x.avatar_path?supabase.storage.from('boli-avatars').getPublicUrl(x.avatar_path).data.publicUrl:null};});
      const commentsWithNames={};Object.entries(groupedComments).forEach(([id,rows])=>commentsWithNames[id]=rows.map(row=>({...row,author_name:profileMap[row.author_id]?.name||'BOLI member'})));setPostComments(commentsWithNames);
      setProfiles(profileMap);
      const hydrated=await Promise.all(storyRows.map(async story=>{
        if(!story.media_path) return {...story,media_url:null};
        const remainingSeconds=Math.max(1,Math.floor((new Date(story.expires_at).getTime()-Date.now())/1000));
        const {data}=await supabase.storage.from('boli-stories').createSignedUrl(story.media_path,remainingSeconds);
        return {...story,media_url:data?.signedUrl||null};
      }));
      setStories(hydrated);
      if(activeGroup&&!groupRows.some(x=>x.id===activeGroup.id))setActiveGroup(null);
    } catch(e){setError(e.message||'Could not load Groups and Stories.');}
    finally{setLoading(false);}
  },[userId,activeGroup?.id]);

  useEffect(()=>{load();},[load]);
  useEffect(()=>{const params=new URLSearchParams(window.location.search);const target=params.get('groupPost');if(target&&posts.length&&groups.length){const post=posts.find(x=>x.id===target);const group=post&&groups.find(x=>x.id===post.group_id);if(group){setView('groups');setActiveGroup(group);}}const storyId=params.get('story');if(storyId&&stories.length){const story=stories.find(x=>x.id===storyId);if(story)setOpenedStory(story);}},[posts,groups,stories]);
  useEffect(()=>{const timer=setInterval(()=>load(),60000);return()=>clearInterval(timer)},[load]);
  useEffect(()=>()=>{if(storyPreview)URL.revokeObjectURL(storyPreview)},[storyPreview]);

  async function createGroup(e){
    e.preventDefault(); if(!groupName.trim())return;
    setBusy(true);setError('');setNotice('');
    try{
      const {data,error}=await supabase.from('boli_groups').insert({name:groupName.trim(),description:groupDescription.trim()||null,atoll:groupAtoll.trim()||null,island:groupIsland.trim()||null,created_by:userId}).select('id').single();
      if(error)throw error;
      const {error:joinError}=await supabase.from('boli_group_members').insert({group_id:data.id,user_id:userId,role:'admin'});
      if(joinError)throw joinError;
      setGroupName('');setGroupDescription('');setGroupAtoll('');setGroupIsland('');setShowCreate(false);setNotice('Your BOLI community has been created.');await load();
    }catch(e){setError(e.message||'Could not create this community.');}
    finally{setBusy(false);}
  }
  async function joinGroup(group){
    setBusy(true);setError('');
    try{const {error}=await supabase.from('boli_group_members').insert({group_id:group.id,user_id:userId,role:'member'});if(error)throw error;setNotice('You joined '+group.name+'.');await load();}
    catch(e){setError(e.message||'Could not join this community.');}
    finally{setBusy(false);}
  }
  async function leaveGroup(group){
    if(group.created_by===userId){setError('The community creator cannot leave their own group.');return;}
    setBusy(true);setError('');
    try{const {error}=await supabase.from('boli_group_members').delete().eq('group_id',group.id).eq('user_id',userId);if(error)throw error;if(activeGroup?.id===group.id)setActiveGroup(null);setNotice('You left '+group.name+'.');await load();}
    catch(e){setError(e.message||'Could not leave this community.');}
    finally{setBusy(false);}
  }
  async function publishPost(e){
    e.preventDefault();
    const targetGroup=activeGroup||groups.find(group=>group.id===(feedGroupId||myGroups[0]?.id));
    if(!targetGroup||(!postDraft.trim()&&!postFile))return;
    setBusy(true);setError('');setNotice('');
    try{
      let path=null,kind=null;
      if(postFile){if(postFile.size>50*1024*1024)throw new Error('Choose a photo or video smaller than 50 MB.');if(!postFile.type.startsWith('image/')&&!postFile.type.startsWith('video/'))throw new Error('Community posts support photos and videos.');path=userId+'/posts/'+Date.now()+'-'+postFile.name.replace(/[^a-zA-Z0-9._-]/g,'_');kind=postFile.type.startsWith('video/')?'video':'image';const {error:uploadError}=await supabase.storage.from('boli-community').upload(path,postFile,{upsert:false,contentType:postFile.type});if(uploadError)throw uploadError;}
      const {error}=await supabase.from('boli_group_posts').insert({group_id:targetGroup.id,author_id:userId,body:postDraft.trim()||null,media_path:path,media_type:kind});
      if(error)throw error;
      setPostDraft('');setPostFile(null);setPostPreview('');if(postFileRef.current)postFileRef.current.value='';setNotice('Your update was shared with the community.');await load();
    }catch(e){setError(e.message||'Could not publish your update.');}
    finally{setBusy(false);}
  }
  async function togglePostReaction(post){
    const active=myPostReactions.includes(post.id);setBusy(true);setError('');
    try{
      if(active){const {error}=await supabase.from('boli_group_post_reactions').delete().eq('post_id',post.id).eq('user_id',userId);if(error)throw error;setMyPostReactions(v=>v.filter(id=>id!==post.id));setPostReactions(v=>({...v,[post.id]:Math.max(0,(v[post.id]||0)-1)}));}
      else{const {error}=await supabase.from('boli_group_post_reactions').insert({post_id:post.id,user_id:userId});if(error)throw error;setMyPostReactions(v=>[...v,post.id]);setPostReactions(v=>({...v,[post.id]:(v[post.id]||0)+1}));}
    }catch(e){setError(e.message||'Could not update this reaction.');}finally{setBusy(false);}
  }
  async function submitPostComment(e,post){
    e.preventDefault();const body=(commentDrafts[post.id]||'').trim();if(!body)return;
    if(body.length>2000){setError('Comments must be 2,000 characters or fewer.');return;}
    setBusy(true);setError('');
    try{const {data,error}=await supabase.from('boli_group_post_comments').insert({post_id:post.id,author_id:userId,body}).select('id,post_id,author_id,body,created_at').single();if(error)throw error;
      setPostComments(v=>({...v,[post.id]:[...(v[post.id]||[]),{...data,author_name:userName||'You'}]}));setCommentDrafts(v=>({...v,[post.id]:''}));
    }catch(e){setError(e.message||'Could not post your comment.');}finally{setBusy(false);}
  }
  async function shareGroupPost(post){
    const url=new URL('/',window.location.origin);url.searchParams.set('groupPost',post.id);
    setError('');setNotice('');
    try{const result=await shareBoliContent({title:'BOLI community post',text:(post.body||'A photo or video shared in a BOLI island community').slice(0,180),url:url.toString()});if(result.cancelled)return;
      const {error}=await supabase.from('boli_group_post_shares').insert({post_id:post.id,shared_by:userId});if(error)console.warn('BOLI community share count could not be saved:',error.message);else setPostShareCounts(v=>({...v,[post.id]:(v[post.id]||0)+1}));
      setNotice(result.copied?'Post link copied. Choose a contact or app to share it.':'Post shared.');
    }catch(e){setError(e.message||'Could not share this community post.');}
  }
  async function publishStory(e){
    e.preventDefault();if(!storyDraft.trim()&&!storyFile)return;
    setBusy(true);setError('');setNotice('');
    try{
      let path=null,kind=null;
      if(storyFile){
        if(storyFile.size>20*1024*1024)throw new Error('Choose a photo or video smaller than 20 MB.');
        if(!/^image\//.test(storyFile.type)&&!/^video\//.test(storyFile.type))throw new Error('Stories support photos and videos.');
        path=userId+'/stories/'+Date.now()+'-'+storyFile.name.replace(/[^a-zA-Z0-9._-]/g,'_');kind=storyFile.type.startsWith('video/')?'video':'image';
        const {error}=await supabase.storage.from('boli-stories').upload(path,storyFile,{upsert:false,contentType:storyFile.type});
        if(error)throw error;
      }
      const {error}=await supabase.from('boli_stories').insert({user_id:userId,body:storyDraft.trim()||null,media_path:path,media_type:kind,expires_at:new Date(Date.now()+24*60*60*1000).toISOString()});
      if(error)throw error;
      setStoryDraft('');setStoryFile(null);setStoryPreview('');setNotice('Your Story is live for 24 hours.');await load();
    }catch(e){setError(e.message||'Could not publish your Story.');}
    finally{setBusy(false);}
  }
  async function shareStory(story){
    const url=new URL('/',window.location.origin);url.searchParams.set('story',story.id);
    setError('');setNotice('');
    try{const result=await shareBoliContent({title:'BOLI Story',text:story.body||'A 24-hour moment shared in BOLI',url:url.toString()});if(result.cancelled)return;setNotice(result.copied?'Story link copied. Choose a contact or app to share it.':'Story shared.');}
    catch(e){setError(e.message||'Could not share this Story.');}
  }
  async function removeStory(story){
    setBusy(true);setError('');
    try{if(story.media_path){const {error:mediaError}=await supabase.storage.from('boli-stories').remove([story.media_path]);if(mediaError)throw mediaError;}const {error}=await supabase.from('boli_stories').delete().eq('id',story.id).eq('user_id',userId);if(error)throw error;setOpenedStory(null);setNotice('Your Story was removed.');await load();}
    catch(e){setError(e.message||'Could not remove this Story.');}
    finally{setBusy(false);}
  }
  const myGroupIds=new Set(members.filter(x=>x.user_id===userId).map(x=>x.group_id));
  const myGroups=groups.filter(x=>myGroupIds.has(x.id));
  const groupMembers=activeGroup?members.filter(x=>x.group_id===activeGroup.id):[];
  const groupPosts=activeGroup?posts.filter(x=>x.group_id===activeGroup.id):[];
  const storyTime=story=>Math.max(0,Math.ceil((new Date(story.expires_at)-Date.now())/3600000));
  function renderPostActions(post){
    const comments=postComments[post.id]||[];
    return <><div className="community-post-actions">
      <button type="button" className={myPostReactions.includes(post.id)?'active':''} aria-pressed={myPostReactions.includes(post.id)} onClick={()=>togglePostReaction(post)} disabled={busy}><Heart size={17}/><span>{myPostReactions.includes(post.id)?'Liked':'Like'}</span><b>{postReactions[post.id]||0}</b></button>
      <button type="button" aria-expanded={!!openPostComments[post.id]} onClick={()=>setOpenPostComments(v=>({...v,[post.id]:!v[post.id]}))}><MessageCircle size={17}/><span>Comment</span><b>{comments.length}</b></button>
      <button type="button" onClick={()=>shareGroupPost(post)}><Share2 size={17}/><span>Share</span><b>{postShareCounts[post.id]||0}</b></button>
    </div>{openPostComments[post.id]&&<div className="community-comments-panel">
      {comments.map(comment=><div className="community-comment-row" key={comment.id}><strong>{comment.author_name||'BOLI member'}</strong><p>{comment.body}</p><small>{new Date(comment.created_at).toLocaleString()}</small></div>)}
      {!comments.length&&<small className="muted">Be the first to comment.</small>}
      <form className="community-comment-compose" onSubmit={e=>submitPostComment(e,post)}><input maxLength={2000} value={commentDrafts[post.id]||''} onChange={e=>setCommentDrafts(v=>({...v,[post.id]:e.target.value}))} placeholder="Write a comment…" aria-label="Write a comment" required/><button type="submit" disabled={busy||!(commentDrafts[post.id]||'').trim()}><Send size={15}/></button></form>
    </div>}</>;
  }

  return <section className="content-view phase-two-view">
    <div className="commons-kicker">BOLI · ISLAND NETWORK</div>
    <div className="commons-title-row"><div><h1>Ravvehin</h1><p className="muted">Stories and moments from your islands.</p></div><span className="commons-mark">✦</span></div>
    <div className="phase-two-switch"><button className={view==='groups'?'active':''} onClick={()=>{setView('groups');setActiveGroup(null)}}><UsersRound size={16}/> Groups</button><button className={view==='stories'?'active':''} onClick={()=>setView('stories')}><Clock3 size={16}/> 24-hour Stories</button></div>
    {error&&<div className="phase-two-alert error">{error}<button onClick={()=>setError('')}><X size={14}/></button></div>}
    {notice&&<div className="phase-two-alert success">{notice}<button onClick={()=>setNotice('')}><X size={14}/></button></div>}
    {view==='groups'&&<>{activeGroup?<><button className="phase-two-back" onClick={()=>setActiveGroup(null)}>← Island Feed</button><div className="phase-two-group-hero"><span className="phase-two-group-icon"><UsersRound size={24}/></span><div><h3>{activeGroup.name}</h3><p>{activeGroup.description||'A BOLI community for sharing and preserving local stories.'}</p><small>{activeGroup.island||'Maldives'}{activeGroup.atoll?' · '+activeGroup.atoll+' Atoll':''} · {groupMembers.length} members</small></div></div><form className="phase-two-compose community-post-composer" onSubmit={publishPost}><textarea rows="2" maxLength="3000" value={postDraft} onChange={e=>setPostDraft(e.target.value)} placeholder="Share a photo, video or update…"/><div className="community-compose-tools"><label className="community-media-pick"><Camera size={17}/> Photo / video<input ref={postFileRef} type="file" accept="image/*,video/*" onChange={e=>{const file=e.target.files?.[0]||null;setPostFile(file);setPostPreview(file?URL.createObjectURL(file):'')}}/></label><button className="primary-button" type="submit" disabled={busy||(!postDraft.trim()&&!postFile)}><Send size={15}/> Share</button></div>{postPreview&&(postFile?.type.startsWith('video/')?<video className="community-upload-preview" src={postPreview} controls/>:<img className="community-upload-preview" src={postPreview} alt="Post preview"/>)}<small className="muted">Photos and videos up to 50 MB</small></form><div className="phase-two-post-list">{groupPosts.length?groupPosts.map(post=><article className="phase-two-post community-feed-post" key={post.id}><div className="phase-two-post-author"><span className="phase-two-avatar">{(profiles[post.author_id]?.name||'B').slice(0,1).toUpperCase()}</span><div><strong>{profiles[post.author_id]?.name||'BOLI member'}</strong><small>{activeGroup.name||'Island Community'} · {new Date(post.created_at).toLocaleString()}</small></div></div>{post.body&&<p>{post.body}</p>}{post.media_url&&(post.media_type==='video'?<video className="community-post-media" src={post.media_url} controls playsInline preload="metadata"/>:<img className="community-post-media" src={post.media_url} alt="Community post" loading="lazy"/>)}{renderPostActions(post)}</article>):<div className="phase-two-empty">This community is ready for its first update.</div>}</div><button className="phase-two-leave" onClick={()=>leaveGroup(activeGroup)} disabled={busy||activeGroup.created_by===userId}>{activeGroup.created_by===userId?'You created this community':'Leave community'}</button></>
      :<><header className="island-feed-header"><div><span className="eyebrow">YOUR ISLANDS</span><h2>Island feed</h2></div><button className="commons-create-button" onClick={()=>setShowCreate(v=>!v)}><Plus size={16}/> New group</button></header>
      {showCreate&&<form className="phase-two-create" onSubmit={createGroup}><div className="phase-two-heading"><div><span className="eyebrow">START A NEW CIRCLE</span><h3>Create a community</h3></div><button type="button" className="phase-two-icon-button" onClick={()=>setShowCreate(false)}><X size={17}/></button></div><label>Community name<input required maxLength="70" value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="e.g. Kaashidhoo Community"/></label><label>What is this community about?<textarea rows="3" maxLength="500" value={groupDescription} onChange={e=>setGroupDescription(e.target.value)} placeholder="Share its purpose…"/></label><div className="phase-two-fields"><label>Atoll<input maxLength="60" value={groupAtoll} onChange={e=>setGroupAtoll(e.target.value)} placeholder="Type atoll"/></label><label>Island<input maxLength="80" value={groupIsland} onChange={e=>setGroupIsland(e.target.value)} placeholder="Type island"/></label></div><button className="primary-button" type="submit" disabled={busy||!groupName.trim()}>{busy?'Creating…':'Create community'}</button></form>}
      <div className="island-feed-community-strip"><div className="island-feed-strip-title"><strong>Your communities</strong><span className="muted">{myGroups.length} joined</span></div><div className="island-feed-community-scroll">{myGroups.map(group=><button key={group.id} className={feedGroupId===group.id?'selected':''} onClick={()=>{setFeedGroupId(group.id);setActiveGroup(group)}}><span className="phase-two-group-icon"><UsersRound size={18}/></span><strong>{group.name}</strong></button>)}{!myGroups.length&&<span className="muted">Join an island community to start your feed.</span>}</div></div>
      {myGroups.length>0&&<form className="island-feed-composer community-post-composer" onSubmit={publishPost}><div className="island-feed-composer-top"><span className="phase-two-avatar">{(userName||'B').slice(0,1).toUpperCase()}</span><select aria-label="Choose community" value={feedGroupId||myGroups[0]?.id||''} onChange={e=>setFeedGroupId(e.target.value)}>{myGroups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></div><textarea rows="2" maxLength="3000" value={postDraft} onChange={e=>setPostDraft(e.target.value)} placeholder="Share something with your island community…"/><div className="island-feed-composer-bottom"><label className="community-media-pick"><Camera size={17}/> Photo / video<input ref={postFileRef} type="file" accept="image/*,video/*" onChange={e=>{const file=e.target.files?.[0]||null;setPostFile(file);setPostPreview(file?URL.createObjectURL(file):'')}}/></label><button className="primary-button" type="submit" disabled={busy||(!postDraft.trim()&&!postFile)}><Send size={15}/> Post</button></div>{postPreview&&(postFile?.type.startsWith('video/')?<video className="community-upload-preview" src={postPreview} controls/>:<img className="community-upload-preview" src={postPreview} alt="Post preview"/>)}<small className="muted">Post to your selected community</small></form>}
      <div className="island-feed-posts">{posts.map(post=>{const group=groups.find(g=>g.id===post.group_id);return <article className="island-feed-post community-feed-post" key={post.id}><header><span className="phase-two-avatar">{(profiles[post.author_id]?.name||'B').slice(0,1).toUpperCase()}</span><div><strong>{profiles[post.author_id]?.name||'BOLI member'}</strong><small>{group?.name||'Island Community'} · {new Date(post.created_at).toLocaleString()}</small></div><button onClick={()=>group&&setActiveGroup(group)}>Open</button></header>{post.body&&<p>{post.body}</p>}{post.media_url&&(post.media_type==='video'?<video className="community-post-media" src={post.media_url} controls playsInline preload="metadata"/>:<img className="community-post-media" src={post.media_url} alt="Community post" loading="lazy"/>)}{renderPostActions(post)}</article>})}{!posts.length&&<div className="island-feed-empty"><UsersRound size={28}/><strong>Your island feed starts here</strong><p>Join a community or create one to see local updates, announcements and conversations in this feed.</p><button className="primary-button" onClick={()=>setShowCreate(true)}>Create your community</button></div>}</div>
      <section className="island-feed-discover"><div className="island-feed-section-heading"><strong>Discover communities</strong><span>{groups.filter(g=>!myGroupIds.has(g.id)).length}</span></div><label className="phase-two-search"><Search size={17}/><input type="search" value={groupSearch} onChange={e=>setGroupSearch(e.target.value)} placeholder="Find island communities" aria-label="Search communities"/></label>{groups.filter(g=>!myGroupIds.has(g.id)&&(g.name+' '+(g.island||'')+' '+(g.atoll||'')).toLowerCase().includes(groupSearch.toLowerCase())).map(group=><article className="phase-two-group-card" key={group.id}><span className="phase-two-group-icon"><UsersRound size={20}/></span><span><strong>{group.name}</strong><small>{group.island||'Maldives'}{group.atoll?' · '+group.atoll+' Atoll':''}</small><small>{members.filter(x=>x.group_id===group.id).length} members</small></span><button className="phase-two-join" onClick={()=>joinGroup(group)} disabled={busy}>Join</button></article>)}</section></>}
    </>}
    {view==='stories'&&<><div className="phase-two-heading"><div><span className="eyebrow">MOMENTS THAT FADE, MEMORIES THAT STAY</span><h2>Stories</h2></div><span className="phase-two-expiry">24 HOURS</span></div><form className="phase-two-create phase-two-story-form" onSubmit={publishStory}><label>Share a moment<textarea rows="2" maxLength="500" value={storyDraft} onChange={e=>setStoryDraft(e.target.value)} placeholder="What is happening around you?"/></label><label className="phase-two-file-label"><Camera size={17}/> {storyFile?storyFile.name:'Add a photo or video'}<input type="file" accept="image/*,video/*" onChange={e=>{const f=e.target.files?.[0]||null;setStoryFile(f);setStoryPreview(f?URL.createObjectURL(f):'')}}/></label>{storyPreview&&(storyFile?.type.startsWith('video/')?<video className="phase-two-preview" src={storyPreview} controls/>:<img className="phase-two-preview" src={storyPreview} alt="Story preview"/>)}<button className="primary-button" type="submit" disabled={busy||(!storyDraft.trim()&&!storyFile)}>{busy?'Publishing…':'Share Story'}</button><small className="muted">Stories disappear from BOLI after 24 hours. Maximum media size: 20 MB.</small></form><div className="phase-two-section-label"><span>RECENT STORIES</span><b>{stories.length}</b></div><div className="phase-two-story-grid">{stories.map(story=><button type="button" className="phase-two-story-card social-story-tile" key={story.id} onClick={()=>setOpenedStory(story)}><span className="social-story-cover">{story.media_url?(story.media_type==='video'?<video src={story.media_url} muted playsInline preload="metadata"/>:<img src={story.media_url} alt=""/>):<span className="social-story-empty"><Camera size={25}/></span>}<span className="social-story-avatar">{profiles[story.user_id]?.avatar?<img src={profiles[story.user_id].avatar} alt=""/>:(profiles[story.user_id]?.name||'B').slice(0,1).toUpperCase()}</span><strong>{story.user_id===userId?'Your Story':profiles[story.user_id]?.name||'BOLI member'}</strong><small>{storyTime(story)}h left</small></span></button>)}</div>{stories.length===0&&<div className="phase-two-empty">No active Stories yet. Share the first moment.</div>}</>}
    {loading&&<div className="phase-two-loading"><RefreshCw size={15}/> Updating communities…</div>}
    {openedStory&&<div className="phase-two-story-backdrop" onClick={e=>{if(e.target===e.currentTarget)setOpenedStory(null)}}><section className="phase-two-story-viewer"><button className="phase-two-icon-button" onClick={()=>setOpenedStory(null)}><X size={18}/></button><div className="phase-two-story-owner">{profiles[openedStory.user_id]?.name||'BOLI member'} · {storyTime(openedStory)}h left</div>{openedStory.media_url&&(openedStory.media_type==='video'?<video src={openedStory.media_url} controls autoPlay playsInline/>:<img src={openedStory.media_url} alt="BOLI Story"/>)}{openedStory.body&&<p>{openedStory.body}</p>}<div className="community-story-actions"><button type="button" onClick={()=>shareStory(openedStory)}><Share2 size={16}/> Share Story</button>{openedStory.user_id===userId&&<button className="phase-two-leave" onClick={()=>removeStory(openedStory)} disabled={busy}>Delete Story</button>}</div></section></div>}
  </section>;
}
