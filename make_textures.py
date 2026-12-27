# Draws the card textures. Edit and re-run (needs Pillow) to reskin.
from PIL import Image, ImageDraw, ImageFont
import base64, io, json
def font(s):
    for f in ("DejaVuSerif-Bold.ttf","georgiab.ttf","Georgia Bold.ttf"):
        try: return ImageFont.truetype(f,s)
        except OSError: pass
    return ImageFont.load_default(s)
out={}
def save(name,im):
    im.save(f"textures/{name}.png"); b=io.BytesIO(); im.save(b,"PNG")
    out[name]="data:image/png;base64,"+base64.b64encode(b.getvalue()).decode()
for s,sym in zip("SHDC","♠♥♦♣"):
    col="#c0141c" if s in "HD" else "#15171c"
    for r in "A 2 3 4 5 6 7 8 9 10 J Q K".split():
        im=Image.new("RGB",(256,360),"#fbf9f3"); d=ImageDraw.Draw(im)
        d.rounded_rectangle((6,6,249,353),18,outline="#b9b4a5",width=3)
        corner=Image.new("RGBA",(80,110)); c=ImageDraw.Draw(corner)
        c.text((40,30),r,col,font(46),anchor="mm"); c.text((40,80),sym,col,font(46),anchor="mm")
        im.paste(corner,(8,10),corner); im.paste(corner.rotate(180),(168,240),corner.rotate(180))
        if r in ("J","Q","K"):
            d.rectangle((66,90,190,270),outline=col,width=5)
            d.text((128,150),r,col,font(90),anchor="mm"); d.text((128,230),sym,col,font(60),anchor="mm")
        else: d.text((128,180),sym,col,font(140),anchor="mm")
        save(r+s,im)
im=Image.new("RGB",(256,360),"#f4f4f4"); d=ImageDraw.Draw(im)
d.rounded_rectangle((12,12,243,347),16,fill="#17427c")
for x in range(-360,260,22):
    d.line((x,0,x+360,360),fill="#2c66b0",width=3); d.line((x+360,0,x,360),fill="#2c66b0",width=3)
d.rounded_rectangle((12,12,243,347),16,outline="#f4f4f4",width=8)
d.ellipse((58,140,198,220),fill="#f4f4f4"); d.text((128,180),"Dutch","#17427c",font(40),anchor="mm")
save("back",im)
open("textures.js","w").write("const TEXTURES="+json.dumps(out)+";")
