shader_type spatial;
render_mode cull_back, diffuse_burley;
varying vec3 position_world;
varying vec3 normal_world;
void vertex(){
 position_world=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
 normal_world=normalize(MODEL_NORMAL_MATRIX*NORMAL);
}
float hash3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float noise3(vec3 p){
 vec3 i=floor(p);vec3 f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
}
void fragment(){
 float slope=1.0-clamp(normal_world.y,0.0,1.0);
 float broad=noise3(position_world*.035);
 float grain=noise3(position_world*5.0);
 float strata=sin(position_world.y*1.6+broad*4.0)*.5+.5;
 vec3 dust=mix(vec3(.28,.15,.085),vec3(.56,.37,.22),broad);
 vec3 stone=mix(vec3(.16,.12,.11),vec3(.39,.25,.19),strata);
 ALBEDO=mix(dust,stone,smoothstep(.15,.65,slope))*(.86+.27*grain);
 ROUGHNESS=.83+.12*grain;
}
