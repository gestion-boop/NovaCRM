// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {EquipeView} from './EquipeView';

const fixture = vi.hoisted(() => ({
  role:'super_admin',
  profiles:[] as Record<string,unknown>[],
  roles:[] as {user_id:string;role:string}[],
  memberships:[] as {user_id:string;agency_id:string}[],
  updates:[] as {id:string;payload:Record<string,unknown>}[],
  fail:'',
}));
vi.mock('@/context/AuthContext',()=>({useAuth:()=>({userProfile:{role:fixture.role},currentUser:{uid:'me'},activeAgency:null})}));
vi.mock('@/data/teamMembers',()=>({TEAM_MEMBERS:[
  {id:'historic-deleted',email:'deleted@example.test',name:'Fiche fantôme'},
  {id:'historic-reinvited',email:'new@example.test',name:'Historique réinvité'},
  {id:'historic-missing',email:'missing@example.test',name:'Fiche sans compte'},
]}));
vi.mock('@/lib/teamAvatar',()=>({prepareTeamAvatar:async()=> 'data:image/webp;base64,AAAA'}));
vi.mock('@/lib/supabase',()=>({supabase:{from:(table:string)=>({
  select:async()=>({data:table==='profiles'?fixture.profiles:table==='user_roles'?fixture.roles:fixture.memberships,error:table===fixture.fail?{message:'Requête indisponible'}:null}),
  update:(payload:Record<string,unknown>)=>({eq:(_:string,id:string)=>({select:()=>({maybeSingle:async()=>{
    fixture.updates.push({id,payload});return {data:{id},error:null};
  }})})}),
})}}));

beforeEach(()=>{
  fixture.role='super_admin'; fixture.fail=''; fixture.updates=[];
  fixture.profiles=[
    {id:'historic-deleted',email:'deleted@example.test',is_active:false,full_name:'Ancien compte'},
    {id:'anonymised',email:'deleted-anonymised@removed.local',full_name:'Ancien off'},
    {id:'new-real',email:'new@example.test',full_name:'Compte réinvité'},
    {id:'disabled',email:'paused@example.test',is_active:false,full_name:'Accès suspendu'},
    {id:'guest',email:'guest@example.test',full_name:'Client invité'},
    {id:'agency-only',email:'agency@example.test',full_name:'Membre de l’agence'},
  ];
  fixture.roles=[
    {user_id:'anonymised',role:'commercial'}, {user_id:'new-real',role:'commercial'},
    {user_id:'disabled',role:'intern'}, {user_id:'guest',role:'client_guest'}, {user_id:'orphan',role:'commercial'},
  ];
  fixture.memberships=[{user_id:'agency-only',agency_id:'agency-1'}];
});
afterEach(cleanup);

it('retire les profils supprimés et les fiches sans compte, pas les membres réinvités ou suspendus',async()=>{
  render(<EquipeView/>);
  await screen.findByRole('button',{name:/Compte réinvité/});
  for(const name of ['Fiche fantôme','Ancien compte','Ancien off','Fiche sans compte','Historique réinvité','Client invité','Nouveau collaborateur']){
    expect(screen.queryByRole('button',{name:new RegExp(name)})).toBeNull();
  }
  expect(screen.getByRole('button',{name:/Accès suspendu/})).toBeTruthy();
  expect(screen.getByRole('button',{name:/Membre de l’agence/})).toBeTruthy();
});
it('indique une erreur au lieu de réafficher le catalogue de secours',async()=>{
  fixture.fail='profiles';
  render(<EquipeView/>);
  expect((await screen.findByRole('alert')).textContent).toContain('Impossible de charger les membres');
  expect(screen.queryByRole('button',{name:/Fiche fantôme/})).toBeNull();
});
it('permet au super admin de changer et retirer la photo de la fiche choisie',async()=>{
  render(<EquipeView/>);
  fireEvent.click(await screen.findByRole('button',{name:/Compte réinvité/}));
  const file=screen.getByLabelText('Choisir la photo du membre');
  fireEvent.change(file,{target:{files:[new File(['test'],'avatar.png',{type:'image/png'})]}});
  const remove=await screen.findByRole('button',{name:'Retirer la photo'});
  expect(fixture.updates[0]).toMatchObject({id:'new-real',payload:{avatar_url:'data:image/webp;base64,AAAA'}});
  fireEvent.click(remove);
  await waitFor(()=>expect(fixture.updates[1]).toMatchObject({id:'new-real',payload:{avatar_url:''}}));
});
it('ne présente pas la modification des photos aux autres membres',async()=>{
  fixture.role='commercial';fixture.roles=[];
  render(<EquipeView/>);
  fireEvent.click(await screen.findByRole('button',{name:/Membre de l’agence/}));
  expect(screen.queryByLabelText('Choisir la photo du membre')).toBeNull();
  expect(fixture.updates).toHaveLength(0);
});
