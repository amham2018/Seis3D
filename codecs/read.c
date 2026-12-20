#include <zfp.h>
#include <string.h>
static unsigned char input[4194304];
static float output[1048576];
unsigned char *buffer(void){return input;}
float *decode(unsigned len, unsigned x, unsigned y, unsigned z){
 if(len<8 || len>sizeof(input) || !x || !y || !z || x>1024 || y>1024 || z>1024 || x*y*z>1048576)return NULL;
 memset(input+len,0,sizeof(input)-len);
 bitstream *bits=stream_open(input,sizeof(input));
 zfp_stream *s=zfp_stream_open(bits);
 zfp_field *field=zfp_field_alloc();
 int ok=zfp_read_header(s,field,ZFP_HEADER_FULL) && field->type==zfp_type_float &&
  field->nx==z && field->ny==y && field->nz==x && !field->nw;
 if(ok){
  zfp_field_set_pointer(field,output);
  size_t n=zfp_decompress(s,field);
  ok=n && n<=len;
 }
 zfp_field_free(field);
 zfp_stream_close(s);
 stream_close(bits);
 return ok?output:NULL;
}
