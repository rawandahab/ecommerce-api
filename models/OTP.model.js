const mongoose= require("mongoose");

const Otp_Schema=new mongoose.Schema({

    email:{
        type:String,
        unique:true,
        trim:true,
        lowercase:true,
        required:true
    },
    otp:{
        type:String,
        required:true,
        
    },
    expiresAt:{
        type:Date, // green is color of data type , Date is a data type
          required:true,

    },
    userData:{
type:Object
    } 

})
// the large on         small one
module.exports=mongoose.model("OTP",Otp_Schema)