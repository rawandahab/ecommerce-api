import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const addressSchema =new mongoose.Schema({
    street:{
        type: String,
        required:true
    },
    city:{
        type:String,
        required:true,
    },
    country: { 
        type: String, 
        required: true 
    },
    postalCode: { 
        type: String 
    },
})


const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
    },
    password: {
        type: String,
        required: true,
        select: false,
    },
    phone: {
        type: String,
    },
    avatar:{
        type: String,
        default: "/images/user.webp"
    },
    role:{
      type: String,
      enum: ["admin","customer","masteradmin"],
      default: "customer"
    },
    addresses: [addressSchema],
    // to save the the user multi address in one arrayt
    // and also mongoose gives each address and _id automatically
    wishlist: [{
        type: mongoose.Schema.Types.ObjectId, // to get the type of what will be saved
        ref: "Product"// means that the id we are going to put refers to products 
    }],
    // array of objects so the user can save multi items in the same time 
    isVerified: {
        type: Boolean,
        default: false,
    },
    resetPasswordToken: {
        type: String,
    },
    resetPasswordExpire: {
        type: Date,
    },

});

userSchema.pre("save", async function(){
//check 
    if(!this.isModified("password")){
        return
    }
    this.password = await bcrypt.hash(this.password,10)
})

userSchema.methods.comparePassword=async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword,this.password);
}

// we will use enum in the list not any name as it's built in in mongoose so to choose from a fixed list and nothing else is allowed
const User = mongoose.model("User",userSchema)// user.model to move model to a name // خزن كل الموديل جوه user 

export default User; 
